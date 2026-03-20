const gplay = require('google-play-scraper').default;
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const PACKAGE_ID = 'com.nextbillion.groww';
const OUTPUT_DIR = path.join(__dirname, '../../data/reviews');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'raw_reviews.json');

// Ensure output directory exists
if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

/**
 * Filter PII from text
 * - Phone numbers
 * - Emails
 * - Simple names (common patterns)
 */
function piiFilter(text) {
  if (!text) return '';
  
  // Phone numbers (approximate for Indian numbers, handles strings like +91 99999 99999, 9999999999 etc)
  let cleanText = text.replace(/(\+91[\s-]?)?[6789]\d{9}/g, '[PHONE]');
  cleanText = cleanText.replace(/(\d{5}[\s-]?\d{5})/g, '[PHONE]'); // Also 5-5 digits
  
  // Emails
  cleanText = cleanText.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]');
  
  // Simple "I am [Name]" or "My name is [Name]" patterns
  cleanText = cleanText.replace(/(I am|my name is)\s+([A-Z][a-z]+(\s+[A-Z][a-z]+)?)/gi, (match, p1, p2) => `${p1} [NAME]`);

  // Handles (@username)
  cleanText = cleanText.replace(/@\S+/g, '[USER]');

  return cleanText;
}

/**
 * Fetch reviews for GROWW for the last 8-12 weeks
 */
async function fetchReviews() {
  console.log(`Starting Phase 1: Ingestion for package ${PACKAGE_ID}...`);
  
  const now = new Date();
  const twelveWeeksAgo = new Date(now.getTime() - (12 * 7 * 24 * 60 * 60 * 1000));
  
  let allReviews = [];
  let nextToken;
  let reachedLimit = false;

  try {
    // Fetch multiple pages until we hit the date limit
    // Note: gplay-scraper can be slow for many pages. We'll fetch up to 1000 reviews for this phase.
    
    let count = 0;
    const MAX_REVIEWS = 1000;

    while (allReviews.length < MAX_REVIEWS && !reachedLimit) {
      const result = await gplay.reviews({
        appId: PACKAGE_ID,
        sort: gplay.sort.NEWEST,
        num: 100,
        nextPaginationToken: nextToken
      });

      const reviews = result.data || result; // Structure varies slightly
      nextToken = result.nextPaginationToken;

      if (!reviews || reviews.length === 0) break;

      for (const review of reviews) {
        const reviewDate = new Date(review.date);
        
        if (reviewDate < twelveWeeksAgo) {
          reachedLimit = true;
          break;
        }

        // Filter: reviews < 5 words
        const words = review.text.split(/\s+/).filter(w => w.length > 0);
        if (words.length < 5) continue;

        // PII Filtering
        const sanitizedText = piiFilter(review.text);

        allReviews.push({
          reviewId: review.id,
          rating: review.score,
          text: sanitizedText,
          date: review.date.split('T')[0] // YYYY-MM-DD
        });

        if (allReviews.length >= MAX_REVIEWS) break;
      }

      if (!nextToken) break;
      console.log(`Fetched ${allReviews.length} reviews so far...`);
    }

    console.log(`Phase 1 Complete. Total reviews ingested: ${allReviews.length}`);
    
    // Save to file
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(allReviews, null, 2));
    console.log(`Data saved to ${OUTPUT_FILE}`);

    // Show sample JSON output
    if (allReviews.length > 0) {
      console.log('Sample Review JSON:');
      console.log(JSON.stringify(allReviews[0], null, 2));
    } else {
      console.log('No reviews found in the specified timeframe.');
    }

    return allReviews;
  } catch (error) {
    console.error('Error in Phase 1 Ingestion:', error);
  }
}

if (require.main === module) {
  fetchReviews();
}

module.exports = { fetchReviews, piiFilter };
