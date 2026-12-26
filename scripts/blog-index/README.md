# Publishing an article

Publish the canonical article page with its original date, matching structured data and the existing sitemap entry. Add its single listing record to inventory.json. Use a unique stable slug, canonical root-relative URL, existing category key, title, summary, original artwork, descriptive alt text, ISO publication date and matching modified date if present. Use draft until publication. Array order breaks same-day ties. Editing an article never moves it ahead of newer publications.

Optional coverTitle shortens the magazine headline. Use framing.region for normalized left, top, right and bottom crop boundaries, or framing.contain for inset diagrams. For a custom 4:5 cover, set coverImage and coverAlt and omit framing. The original artwork still supplies desktop images.

Run npm ci and npx playwright install chromium once. Run npm run build:blogs after changes. It generates both listings, search inputs, counts and structured data from the inventory. Commit the inventory, generated blogs/index.html, changed hero rules and new assets/img/blog-index WebPs along with the article and sitemap. Keep original assets. Changes to encoder logic require incrementing pipelineVersion in images.mjs. Run npm run audit:blogs and npm test before review. The audit checks generated output without rewriting it.
