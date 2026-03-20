const fs = require('fs');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const REVIEWS_FILE = path.join(__dirname, '../../data/reviews/raw_reviews.json');
const THEMES_FILE = path.join(__dirname, '../../data/reviews/themes.json');
const CLASSIFIED_FILE = path.join(__dirname, '../../data/reviews/classified_reviews.json');

const MODEL = 'llama-3.3-70b-versatile'; // Llama 3.3 70B

/**
 * Step 2a: Stratified sampling and theme discovery
 */
async function discoverThemes(reviews) {
  console.log('Starting Step 2a: Theme Discovery...');

  // Stratified sampling (by rating)
  const sampledReviews = [];
  const reviewsByRating = { 1: [], 2: [], 3: [], 4: [], 5: [] };

  reviews.forEach(r => reviewsByRating[r.rating].push(r));

  const totalReviews = reviews.length;
  const sampleSize = 150;

  Object.keys(reviewsByRating).forEach(rating => {
    const ratingCount = reviewsByRating[rating].length;
    const ratingSampleSize = Math.round((ratingCount / totalReviews) * sampleSize);
    
    // Shuffle and pick
    const shuffled = reviewsByRating[rating].sort(() => 0.5 - Math.random());
    sampledReviews.push(...shuffled.slice(0, ratingSampleSize));
  });

  // Limit sampled text to fit in prompt
  const sampledTexts = sampledReviews.slice(0, 150).map(r => r.text).join('\n---\n');

  if (!GROQ_API_KEY || GROQ_API_KEY.includes('your_')) {
    console.log('No valid GROQ_API_KEY. Returning default mock themes for GROWW.');
    return ['kyc_issues', 'payment_failure', 'app_glitch', 'negative_ux', 'feature_request'];
  }

  try {
    const response = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
      model: MODEL,
      messages: [
        {
          role: 'system',
          content: 'You are a Product Ops analyst. Categorize the given app reviews into 3-5 distinct "Theme Slugs" (lowercase, no spaces, e.g., kyc_issues, payment_failure). Output ONLY a JSON array of slugs.'
        },
        {
          role: 'user',
          content: `Analyze these reviews and identify 3-5 themes:\n\n${sampledTexts.substring(0, 10000)}` // Limit text
        }
      ],
      response_format: { type: 'json_object' }
    }, {
      headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` }
    });

    const body = response.data;
    const content = JSON.parse(body.choices[0].message.content);
    return content.themes || content.slugs || (Array.isArray(content) ? content : []);
  } catch (error) {
    console.error('Error in Groq API (Theme Discovery):', error.message);
    // Fallback themes
    return ['kyc_issues', 'payment_failure', 'app_glitch', 'negative_ux', 'feature_request'];
  }
}

/**
 * Step 2b: Batch classification
 */
async function classifyBatch(reviews, themes) {
  console.log(`Starting Step 2b: Batch Classification for ${reviews.length} reviews...`);

  // To save tokens and cost, let's process in chunks
  const chunkSize = 20;
  const classifiedReviews = [];

  for (let i = 0; i < reviews.length; i += chunkSize) {
    const chunk = reviews.slice(i, i + chunkSize);
    console.log(`Processing chunk ${Math.floor(i/chunkSize) + 1}/${Math.ceil(reviews.length/chunkSize)}...`);

    if (!GROQ_API_KEY || GROQ_API_KEY.includes('your_')) {
      // Mock classification for review
      chunk.forEach(r => {
        const theme = themes[Math.floor(Math.random() * themes.length)];
        classifiedReviews.push({ ...r, theme });
      });
      continue;
    }

    try {
      const response = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
        model: MODEL,
        messages: [
          {
            role: 'system',
            content: `You are a classifier. Assign each review to one of these themes: ${themes.join(', ')}. Output ONLY a JSON array of objects with "reviewId" and "theme".`
          },
          {
            role: 'user',
            content: `Classify these reviews:\n\n${chunk.map(c => `[ID: ${c.reviewId}] ${c.text}`).join('\n')}`
          }
        ],
        response_format: { type: 'json_object' }
      }, {
        headers: { 'Authorization': `Bearer ${GROQ_API_KEY}` }
      });

      const body = response.data;
      const content = JSON.parse(body.choices[0].message.content);
      const results = content.classifications || (Array.isArray(content) ? content : []);

      chunk.forEach(r => {
        const match = results.find(res => res.reviewId === r.reviewId);
        classifiedReviews.push({ ...r, theme: match ? match.theme : 'others' });
      });

    } catch (error) {
      console.error('Error in Groq API (Batch Classification):', error.message);
      chunk.forEach(r => classifiedReviews.push({ ...r, theme: 'others' }));
    }
  }

  return classifiedReviews;
}

async function runPhase2() {
  if (!fs.existsSync(REVIEWS_FILE)) {
    console.error('No raw reviews found. Run Phase 1 first.');
    return;
  }

  const reviews = JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf-8'));
  
  // Step 2a: Discovery
  const themes = await discoverThemes(reviews);
  fs.writeFileSync(THEMES_FILE, JSON.stringify(themes, null, 2));
  console.log(`Phase 2a Complete. Identified Themes: ${themes.join(', ')}`);

  // Step 2b: Classification
  // For time-efficiency during testing, limit to 100 reviews if using mock data
  const limitReviews = (!GROQ_API_KEY || GROQ_API_KEY.includes('your_')) ? reviews.slice(0, 100) : reviews;
  const classified = await classifyBatch(limitReviews, themes);
  
  fs.writeFileSync(CLASSIFIED_FILE, JSON.stringify(classified, null, 2));
  console.log(`Phase 2b Complete. Classified ${classified.length} reviews and saved to ${CLASSIFIED_FILE}`);

  // Show sample
  if (classified.length > 0) {
    console.log('Sample Classified Output:');
    console.log(JSON.stringify(classified[0], null, 2));
  }
}

if (require.main === module) {
  runPhase2();
}

module.exports = { discoverThemes, classifyBatch };
