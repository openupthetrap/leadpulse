(() => {
  const SCROLL_CONTAINER_SELECTORS = [
    '[role="feed"]',
    'div[aria-label*="Results for"]',
    '.m6QErb.DxyBCb.kA9KIf.dS8AEf',
    '.m6QErb[aria-label]',
    '.m6QErb'
  ];

  const LISTING_SELECTORS = [
    'div.Nv2PK',
    'a.hfpxzc',
    '[jsaction*="placeCard"]'
  ];

  function findScrollContainer() {
    for (const sel of SCROLL_CONTAINER_SELECTORS) {
      const el = document.querySelector(sel);
      if (el && el.scrollHeight > el.clientHeight) return el;
    }
    return null;
  }

  function extractText(el, selectors) {
    for (const sel of selectors) {
      const found = el.querySelector(sel);
      if (found && found.textContent.trim()) return found.textContent.trim();
    }
    return '';
  }

  function parseRating(el) {
    const selectors = [
      'span.MW4etd',
      '[aria-label*="stars"]',
      '[aria-label*="star"]',
      'span[role="img"]'
    ];
    for (const sel of selectors) {
      const found = el.querySelector(sel);
      if (!found) continue;
      const label = found.getAttribute('aria-label') || '';
      const ratingMatch = label.match(/([\d.]+)\s*star/i);
      if (ratingMatch) return ratingMatch[1];
      const txt = found.textContent.trim();
      if (/^[\d.]+$/.test(txt)) return txt;
    }
    return '';
  }

  function parseReviews(el) {
    const selectors = [
      'span.UY7F9',
      '[aria-label*="review"]',
      'span.e4rVHe'
    ];
    for (const sel of selectors) {
      const found = el.querySelector(sel);
      if (!found) continue;
      const label = found.getAttribute('aria-label') || '';
      const match = label.match(/([\d,]+)\s*review/i);
      if (match) return match[1];
      const txt = found.textContent.replace(/[()]/g, '').trim();
      if (/^[\d,]+$/.test(txt)) return txt;
    }
    return '';
  }

  function parseAddress(el) {
    // Exclude strings that look like ratings (e.g. "4.9(1,209)") or review counts
    function looksLikeAddress(txt) {
      if (!txt || txt.length < 6) return false;
      if (/^\d[\d.,()]+$/.test(txt)) return false; // pure number/rating
      if (/^\d\.\d/.test(txt)) return false;        // starts with rating like "4.9"
      if (!/[a-zA-Z]/.test(txt)) return false;      // must have letters
      return true;
    }

    const spans = el.querySelectorAll('span.W4Efsd > span.W4Efsd > span');
    for (const span of spans) {
      const txt = span.textContent.trim();
      if (looksLikeAddress(txt) && /\d/.test(txt)) return txt;
    }
    const divs = el.querySelectorAll('.W4Efsd');
    for (const div of divs) {
      const txt = div.textContent.trim().split('·')[0].trim();
      if (looksLikeAddress(txt) && /\d{2,}/.test(txt) && txt.length > 8) return txt;
    }
    return '';
  }

  function parsePhone(el) {
    const allText = el.querySelectorAll('span.W4Efsd span, div.W4Efsd span');
    for (const span of allText) {
      const txt = span.textContent.trim();
      if (/^[\+\(]?\d[\d\s\-\(\)]{6,}$/.test(txt)) return txt;
    }
    return '';
  }

  function parseWebsite(el) {
    const anchors = el.querySelectorAll('a[data-href], a[href]');
    for (const a of anchors) {
      const href = a.getAttribute('data-href') || a.getAttribute('href') || '';
      if (
        href.startsWith('http') &&
        !href.includes('google.com') &&
        !href.includes('maps') &&
        !href.startsWith('/') &&
        !href.includes('goo.gl')
      ) {
        return href.split('?')[0];
      }
    }
    return '';
  }

  function parseName(el) {
    const selectors = [
      '.qBF1Pd',
      '.fontHeadlineSmall',
      'span[jsan*="t.qBF1Pd"]',
      'div[role="heading"]',
      'h3',
      '.fontBodyMedium .fontHeadlineSmall'
    ];
    return extractText(el, selectors);
  }

  function parseCategory(el) {
    const selectors = [
      '.W4Efsd:first-of-type .W4Efsd span:first-child',
      'span.W4Efsd span'
    ];
    for (const sel of selectors) {
      const found = el.querySelector(sel);
      if (found) {
        const txt = found.textContent.trim();
        if (txt && !txt.match(/^\d/) && txt.length > 2 && txt.length < 50) return txt;
      }
    }
    return '';
  }

  function scrapeListings() {
    const results = [];
    const seen = new Set();

    const containers = document.querySelectorAll('div.Nv2PK, div[jsaction*="mouseover:pane"]');

    containers.forEach(card => {
      const name = parseName(card);
      if (!name || seen.has(name)) return;
      seen.add(name);

      const rating = parseRating(card);
      const reviews = parseReviews(card);
      const address = parseAddress(card);
      const phone = parsePhone(card);
      const website = parseWebsite(card);
      const category = parseCategory(card);

      const mapLink = card.querySelector('a.hfpxzc, a[href*="/maps/place"]');
      const mapsUrl = mapLink ? mapLink.href : '';

      results.push({ name, rating, reviews, category, address, phone, website, mapsUrl });
    });

    if (results.length === 0) {
      const anchors = document.querySelectorAll('a.hfpxzc[href*="/maps/place"]');
      anchors.forEach(a => {
        const name = a.getAttribute('aria-label') || '';
        if (!name || seen.has(name)) return;
        seen.add(name);
        results.push({ name, rating: '', reviews: '', category: '', address: '', phone: '', website: '', mapsUrl: a.href });
      });
    }

    return results;
  }

  async function autoScrollAndScrape(maxScrolls = 15) {
    return new Promise(resolve => {
      const container = findScrollContainer();
      if (!container) {
        resolve(scrapeListings());
        return;
      }

      let scrollCount = 0;
      let lastHeight = 0;
      let stuckCount = 0;

      const scroll = () => {
        container.scrollBy({ top: 800, behavior: 'smooth' });
        scrollCount++;

        setTimeout(() => {
          const newHeight = container.scrollHeight;
          if (newHeight === lastHeight) {
            stuckCount++;
          } else {
            stuckCount = 0;
            lastHeight = newHeight;
          }

          if (scrollCount >= maxScrolls || stuckCount >= 5) {
            setTimeout(() => resolve(scrapeListings()), 800);
          } else {
            scroll();
          }
        }, 1400);
      };

      scroll();
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === 'SCRAPE') {
      const scrollFirst = msg.scroll !== false;
      const maxScrolls = msg.maxScrolls || 15;

      if (scrollFirst) {
        autoScrollAndScrape(maxScrolls).then(data => sendResponse({ ok: true, data }));
      } else {
        sendResponse({ ok: true, data: scrapeListings() });
      }
      return true;
    }
  });

  window.__leadpulse_ready = true;
})();
