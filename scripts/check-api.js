// Paste this in Chrome Console on the Rahmah Institute page
(async () => {
  console.log('=== CHECKING ALL DATA SOURCES FOR TEACHER EMAILS ===');
  
  // 1. Check Network: intercept future API calls
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const resp = await originalFetch.apply(this, args);
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
    if (url.includes('teacher') || url.includes('scholar') || url.includes('tutor') || url.includes('api')) {
      try {
        const clone = resp.clone();
        const data = await clone.json();
        console.log('[API]', url, data);
        const str = JSON.stringify(data);
        const emails = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
        if (emails) console.log('[API EMAILS]', [...new Set(emails)]);
        else console.log('[API] No emails found in', url);
      } catch {}
    }
    return resp;
  };
  console.log('[1] Fetch interceptor installed. Scroll or click to trigger API calls.');

  // 2. Check React fiber deeply on teacher cards
  const cards = document.querySelectorAll('[class*="card"], [class*="listing"], [class*="profile"], [class*="teacher"], [class*="instructor"], article');
  console.log('[2] Found', cards.length, 'card elements. Checking React state...');
  
  for (let i = 0; i < Math.min(cards.length, 5); i++) {
    const card = cards[i];
    const allKeys = Object.keys(card);
    const reactKeys = allKeys.filter(k => k.startsWith('__react'));
    
    for (const key of reactKeys) {
      try {
        // Walk deep into React fiber
        let fiber = card[key];
        let depth = 0;
        while (fiber && depth < 15) {
          const props = fiber.memoizedProps || fiber.pendingProps;
          if (props && typeof props === 'object') {
            const str = JSON.stringify(props, null, 0);
            const emails = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
            if (emails) {
              console.log('[REACT FIBER EMAILS] Card', i, ':', [...new Set(emails)], 'at depth', depth);
              console.log('[REACT FIBER DATA] Card', i, ':', str.substring(0, 500));
            }
          }
          fiber = fiber.child || fiber.sibling || fiber.return?.sibling;
          depth++;
        }
      } catch (e) {}
    }
  }

  // 3. Check all script tags for teacher data
  const scripts = document.querySelectorAll('script');
  for (const script of scripts) {
    const text = script.textContent || '';
    if (text.length < 100) continue;
    // Look for teacher/scholar arrays
    if (text.includes('teacher') || text.includes('scholar') || text.includes('tutor') || text.includes('instructor')) {
      const emails = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
      if (emails) console.log('[SCRIPT EMAILS]', [...new Set(emails)]);
    }
  }

  // 4. Check window for any data stores
  console.log('[4] Checking window globals...');
  const checked = new Set();
  for (const key of Object.keys(window)) {
    try {
      if (key.startsWith('__') || key.includes('data') || key.includes('store') || key.includes('state')) {
        if (checked.has(key)) continue;
        checked.add(key);
        const val = window[key];
        if (val && typeof val === 'object') {
          const str = JSON.stringify(val);
          if (str.length > 100) {
            const emails = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
            if (emails) console.log('[WINDOW.' + key + ' EMAILS]', [...new Set(emails)]);
          }
        }
      }
    } catch {}
  }

  console.log('=== DONE. Now scroll down to load more teachers, or click "View Profile" on a teacher. Check console for [API] logs. ===');
})();
