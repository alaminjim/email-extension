// This script checks if teacher card data contains emails in React state / __NEXT_DATA__ / window globals
(() => {
  // Check __NEXT_DATA__
  const nextData = window.__NEXT_DATA__;
  if (nextData) {
    console.log('[CHECK] __NEXT_DATA__ found');
    const str = JSON.stringify(nextData);
    const emailMatches = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
    if (emailMatches) {
      console.log('[CHECK] Emails in __NEXT_DATA__:', [...new Set(emailMatches)]);
    } else {
      console.log('[CHECK] No emails in __NEXT_DATA__');
    }
    // Check for teacher/scholar data
    const props = nextData.props?.pageProps;
    if (props) {
      const keys = Object.keys(props);
      console.log('[CHECK] pageProps keys:', keys);
      for (const key of keys) {
        const val = props[key];
        if (Array.isArray(val)) {
          console.log(`[CHECK] ${key}: Array[${val.length}]`);
          if (val.length > 0 && typeof val[0] === 'object') {
            console.log(`[CHECK] ${key}[0] keys:`, Object.keys(val[0]));
            // Check first item for email-like fields
            const itemStr = JSON.stringify(val[0]);
            const itemEmails = itemStr.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
            if (itemEmails) console.log(`[CHECK] ${key}[0] has emails:`, itemEmails);
            // Check for contact/phone fields
            const contactFields = Object.keys(val[0]).filter(k => 
              /email|contact|phone|mail/i.test(k)
            );
            if (contactFields.length) console.log(`[CHECK] ${key}[0] contact fields:`, contactFields);
          }
        }
      }
    }
  }

  // Check window globals
  const globals = ['__INITIAL_STATE__', '__NUXT__', '__VUE_SSR_CONTEXT__', 'pageData', '__APP_DATA__'];
  for (const g of globals) {
    if (window[g]) {
      const str = JSON.stringify(window[g]).substring(0, 500);
      console.log(`[CHECK] ${g} found, first 500 chars:`, str);
    }
  }

  // Check React fiber for teacher cards
  const cards = document.querySelectorAll('[class*="card"], [class*="teacher"], [class*="listing"], article');
  console.log(`[CHECK] Found ${cards.length} card-like elements`);
  for (const card of Array.from(cards).slice(0, 3)) {
    const reactKeys = Object.keys(card).filter(k => k.startsWith('__reactFiber$') || k.startsWith('__reactProps$'));
    if (reactKeys.length) {
      for (const key of reactKeys) {
        try {
          const fiber = card[key];
          const props = fiber?.memoizedProps || fiber?.pendingProps || fiber;
          if (props && typeof props === 'object') {
            const propStr = JSON.stringify(props).substring(0, 1000);
            const emails = propStr.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
            if (emails) {
              console.log(`[CHECK] React ${key} on card has emails:`, emails);
            }
            // Check for teacher data objects
            const keys = Object.keys(props).filter(k => typeof props[k] === 'object' && props[k] !== null);
            for (const k of keys) {
              const objStr = JSON.stringify(props[k]);
              if (objStr.length > 50) {
                const objEmails = objStr.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
                if (objEmails) console.log(`[CHECK] props.${k} has emails:`, objEmails);
              }
            }
          }
        } catch {}
      }
    }
  }

  console.log('[CHECK] Done');
})();
