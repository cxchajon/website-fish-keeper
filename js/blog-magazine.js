(() => {
  // Set the initial layout before the first article can paint. If the script
  // cannot load, the static index remains fully navigable.
  const mobile = matchMedia('(max-width: 640px)');
  if (mobile.matches) document.documentElement.classList.add('is-magazine');
  document.addEventListener('DOMContentLoaded', initialize, { once: true });
  function initialize() {
    const categories = [...document.querySelectorAll('.u-category')].map(section => ({
      section,
      rack: section.querySelector('.u-rack'),
      issues: [...section.querySelectorAll('.u-issue')],
      panel: section.querySelector('.u-article-panel'),
      counter: section.querySelector('.u-counter'),
      toggle: section.querySelector('.u-view-all'),
      selected: 0,
      expanded: false,
      near: false
    }));
    const topics = document.querySelector('.u-topics');
    const pills = [...topics.querySelectorAll('a')];
    const query = document.querySelector('#query');
    const clear = document.querySelector('#clear');
    const results = document.querySelector('#search-results');
    const library = document.querySelector('#categories');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const brandBar = () => document.querySelector('#global-nav, #site-nav');
    const viewport = window.visualViewport;
    let active = null;
    let searchActive = false;
    let interacting = false;
    let pending;
    let suspendedUntil = 0;
    const focusInterval = 48;
    const focusHysteresis = 32;
    let lastScrollY = window.scrollY;
    let scrollDirection = 0;

    const requests = new WeakMap();
    function loadImage(issue, selected = false) {
      const img = issue.querySelector('img');
      const source = issue.querySelector('source');
      const cover = issue.querySelector('.u-cover');
      let state = requests.get(img);
      if (!state) {
        state = { attempts: 0, pending: false };
        requests.set(img, state);
        img.addEventListener('load', () => {
          if (!mobile.matches || img.currentSrc === source.dataset.preview) return;
          state.pending = false;
          cover.classList.remove('is-loading', 'is-unavailable');
        });
        img.addEventListener('error', () => {
          if (!mobile.matches || !state.pending) return;
          state.pending = false;
          source.srcset = source.dataset.preview;
          cover.classList.remove('is-loading');
          cover.classList.add('is-unavailable');
          if (state.attempts < 2 && navigator.onLine) {
            setTimeout(() => loadImage(issue), 700);
          }
        });
      }
      if (!mobile.matches || issue.hidden || state.pending || source.srcset !== source.dataset.preview ||
          state.attempts >= 4 || (state.attempts >= 2 && !selected)) return;
      state.pending = true;
      state.attempts++;
      cover.classList.add('is-loading');
      cover.classList.remove('is-unavailable');
      img.loading = 'eager';
      img.fetchPriority = selected ? 'high' : 'auto';
      source.srcset = source.dataset.small + ' 320w, ' + source.dataset.large + ' 480w';
    }
    window.addEventListener('online', () => {
      for (const category of categories) {
        if (category.near) category.issues.filter(issue => !issue.hidden).forEach(issue => loadImage(issue, true));
      }
    });

    function updatePanel(category) {
      const issue = category.issues[category.selected];
      if (!issue) return;
      const link = issue.querySelector('a');
      category.panel.querySelector('h3').textContent = issue.querySelector('.card-title').textContent.trim();
      category.panel.querySelector('p').textContent = issue.querySelector('.card-excerpt').textContent;
      category.panel.querySelector('.u-read').href = link.href;
    }
    function update(category, animateRotation = false) {
      const { issues, selected, expanded } = category;
      const length = issues.length;
      issues.forEach((issue, index) => {
        const wasHidden = issue.hidden;
        let position = '';
        if (index === selected) position = 'center';
        else if (length > 2 && index === (selected - 1 + length) % length) position = 'left';
        else if (index === (selected + 1) % length) position = 'right';
        issue.hidden = !expanded && !position;
        issue.dataset.position = position;
        issue.classList.toggle('is-arriving', animateRotation && wasHidden && !!position && position !== 'center');
        if (category.near && !issue.hidden) loadImage(issue, position === 'center');
        const link = issue.querySelector('a');
        if (expanded || position === 'center') link.removeAttribute('aria-description');
        else link.setAttribute('aria-description', 'Select article');
        if (!expanded && position === 'center') link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      });
      category.counter.textContent = length ? (selected + 1) + ' of ' + length : '';
      category.section.querySelector('.u-controls').hidden = expanded || length < 2;
      category.panel.hidden = expanded || active !== category || !length;
      category.section.querySelector('.u-return').hidden = !expanded;
      category.section.classList.toggle('is-expanded', expanded);
      if (category.toggle) {
        category.toggle.textContent = expanded ? 'Collapse (' + length + ')' : 'View all';
        category.toggle.setAttribute('aria-expanded', String(expanded));
        category.toggle.setAttribute('aria-controls', category.section.id + '-covers');
      }
      updatePanel(category);
    }
    function choose(category, index, focus = false) {
      if (!mobile.matches || category.expanded || category.issues.length < 2) return;
      category.selected = (index + category.issues.length) % category.issues.length;
      update(category, true);
      if (focus) category.issues[category.selected].querySelector('a').focus({ preventScroll: true });
    }
    function anchorChange(anchor, action) {
      const top = anchor.getBoundingClientRect().top;
      action();
      const difference = anchor.getBoundingClientRect().top - top;
      if (Math.abs(difference) > 1) window.scrollBy({ top: difference, behavior: 'instant' });
      // A layout correction is not an intentional reversal of the visitor's scroll.
      lastScrollY = window.scrollY;
    }
    function markPill(category) {
      const pill = category ? pills.find(link => link.hash === '#' + category.section.id) : pills[0];
      pills.forEach(link => link.removeAttribute('aria-current'));
      if (!pill) return;
      pill.setAttribute('aria-current', 'location');
      const x = pill.getBoundingClientRect();
      const bar = topics.getBoundingClientRect();
      if (x.left < bar.left || x.right > bar.right) {
        topics.scrollLeft += x.left - bar.left - (bar.width - x.width) / 2;
      }
    }
    function activate(category, stableAnchor) {
      if (active === category) return;
      if (active?.panel.contains(document.activeElement)) return;
      const previous = active;
      const anchor = stableAnchor || category?.rack || previous?.rack;
      const change = () => {
        active = category;
        if (previous) {
          previous.section.classList.remove('is-active');
          previous.panel.hidden = true;
        }
        if (category) {
          category.section.classList.add('is-active');
          category.panel.hidden = category.expanded || !category.issues.length;
        }
        markPill(category);
      };
      if (anchor) anchorChange(anchor, change);
      else change();
    }
    const imageObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {

        const category = categories.find(c => c.rack === entry.target);
        category.near = entry.isIntersecting;
        if (!category.near || !mobile.matches) continue;
        category.issues.filter(issue => !issue.hidden).forEach(issue => loadImage(issue, issue.dataset.position === 'center'));

      }
    }, { rootMargin: '300px 0px' });
    function evaluateFocus() {
      if (!mobile.matches || searchActive || interacting || Date.now() < suspendedUntil || document.querySelector('#global-nav[data-open="true"]')) return;
      const bar = topics.getBoundingClientRect();
      const brandBottom = brandBar()?.getBoundingClientRect().bottom ?? 0;
      const viewportTop = viewport?.offsetTop || 0;
      // Before the pills become sticky, they are in-flow content above the racks.
      // Only the actual persistent chrome occupies the usable viewing area.
      const sticky = bar.top <= brandBottom + 2;
      const top = Math.max(viewportTop, brandBottom, sticky ? bar.bottom : 0);
      const height = Math.min(innerHeight, viewport ? viewportTop + viewport.height : innerHeight);
      if (top >= height) return;
      // Keep the final selection accessible while reading the footer. Its height
      // must not change as the category navigation scrolls out of the library.
      if (topics.parentElement.getBoundingClientRect().bottom <= top) return;
      const usable = height - top;
      const focal = top + usable * .5;
      const entryStart = top + usable * .35;
      const entryEnd = top + usable * .65;
      const retentionEnd = top + usable * .74;
      let best = null;
      let current = null;
      for (const category of categories) {
        const rect = category.rack.getBoundingClientRect();
        // The rack stays the same height when its description changes. For a
        // manually expanded grid, let its visible range participate in focus.
        const center = category.expanded
          ? Math.max(rect.top, Math.min(rect.bottom, focal))
          : (rect.top + rect.bottom) / 2;
        const distance = Math.abs(center - focal);
        const candidate = { category, center, distance };
        if (category === active) current = candidate;
        if (rect.bottom <= top + 25 || rect.top >= height - 25 || center < entryStart || center > entryEnd) continue;
        if (!best || distance < best.distance) best = candidate;
      }
      if (!best) {
        if (!active) return;
        const rect = active.section.getBoundingClientRect();
        // Reading an expanded description or passing through a gap retains the
        // section until another rack qualifies or the section leaves the viewport.
        if (rect.bottom <= top) {
          const following = categories[categories.indexOf(active) + 1]?.rack;
          if (following) activate(null, following);
        } else if (rect.top >= height || (!sticky && current?.center > retentionEnd)) activate(null);
        return;
      }
      if (active && scrollDirection && best.category !== active) {
        const direction = Math.sign(categories.indexOf(best.category) - categories.indexOf(active));
        const activeRect = active.section.getBoundingClientRect();
        // Collapsing the preceding panel can bring part of that rack back into
        // view. Keep the new focus until the visitor reverses direction or leaves it.
        if (direction !== scrollDirection && activeRect.bottom > top && activeRect.top < height) return;
      }
      const currentInBand = current && current.center >= entryStart && current.center <= entryEnd;
      if (!currentInBand || best.distance + focusHysteresis < current.distance) activate(best.category);
    }
    function scheduleFocus() {
      // Do not postpone a pending check during continuous scrolling.
      if (!mobile.matches || pending !== undefined) return;
      const delay = Math.max(focusInterval, suspendedUntil - Date.now());
      pending = setTimeout(() => {
        pending = undefined;
        if (Date.now() < suspendedUntil) scheduleFocus();
        else evaluateFocus();
      }, delay);
    }
    function holdFocus(ms = 120) {
      suspendedUntil = Date.now() + ms;
      clearTimeout(pending);
      pending = undefined;
      scheduleFocus();
    }
    function releaseFocusHold() {
      if (Date.now() >= suspendedUntil) return;
      suspendedUntil = 0;
      clearTimeout(pending);
      pending = undefined;
      scheduleFocus();
    }
    function expand(category, expanded, returnToHeading = false) {
      holdFocus();
      anchorChange(category.section.querySelector('.u-category-head'), () => {
        category.section.classList.add('is-changing-layout');
        category.expanded = expanded;
        update(category);
        requestAnimationFrame(() => requestAnimationFrame(() => category.section.classList.remove('is-changing-layout')));
      });
      if (returnToHeading) {
        category.toggle.scrollIntoView({ block: 'start', behavior: 'instant' });
        category.toggle.focus({ preventScroll: true });
      }
    }

    // A fresh history traversal can rebuild the page instead of using the back/forward cache.
    const returning = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
    const saved = returning ? history.state?.blogSelection : null;
    for (const category of categories) {
      const selected = saved?.[category.section.id];
      if (Number.isInteger(selected) && selected >= 0 && selected < category.issues.length) {
        category.selected = selected;
      }

      category.toggle?.addEventListener('click', () => expand(category, !category.expanded));
      category.section.querySelector('.u-return').addEventListener('click', () => expand(category, false, true));
      category.section.querySelector('.u-prev').addEventListener('click', () => choose(category, category.selected - 1));
      category.section.querySelector('.u-next').addEventListener('click', () => choose(category, category.selected + 1));
      category.rack.addEventListener('keydown', event => {
        if (!mobile.matches || category.expanded || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        choose(category, category.selected + (event.key === 'ArrowLeft' ? -1 : 1), true);
      });
      let start = null;
      let suppressClick = false;
      category.rack.addEventListener('pointerdown', event => {
        if (!mobile.matches || category.expanded || !event.isPrimary || event.button !== 0) return;
        start = { x: event.clientX, y: event.clientY, id: event.pointerId };
        interacting = true;
        suppressClick = false;
      });
      function finish(event) {
        if (!start || event.pointerId !== start.id) return;
        const dx = event.clientX - start.x, dy = event.clientY - start.y;
        const rotated = event.type === 'pointerup' && Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy) * 1.25;
        if (rotated) {
          suppressClick = true;
          choose(category, category.selected + (dx < 0 ? 1 : -1));
        }
        start = null;
        interacting = false;
        // A vertical native pan generates pointercancel; let focus follow it immediately.
        if (event.type === 'pointercancel') {
          releaseFocusHold();
          scheduleFocus();
        } else if (rotated) holdFocus(100);
        else scheduleFocus();
      }
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      category.rack.addEventListener('click', event => {
        if (!mobile.matches) return;
        if (suppressClick) {
          event.preventDefault();
          suppressClick = false;
          return;
        }
        const issue = event.target.closest('.u-issue');
        if (!issue || category.expanded || issue === category.issues[category.selected]) return;
        event.preventDefault();
        choose(category, category.issues.indexOf(issue), event.detail === 0);
      });
    }
    library.addEventListener('click', event => {
      if (!mobile.matches || event.defaultPrevented || !event.target.closest('.u-cover, .u-read')) return;
      const blogSelection = Object.fromEntries(categories.map(c => [c.section.id, c.selected]));
      history.replaceState({ ...history.state, blogSelection }, '');
    });
    function search() {
      if (!mobile.matches) return;
      const terms = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      searchActive = !!terms.length;
      clear.hidden = !query.value;
      library.hidden = searchActive;
      results.hidden = !searchActive;
      const list = document.querySelector('#matches');
      list.replaceChildren();
      if (!searchActive) {
        markPill(active);
        scheduleFocus();
        return;
      }
      markPill(null);
      let count = 0;
      for (const category of categories) {
        for (const issue of category.issues) {
          const title = issue.querySelector('.card-title').textContent.trim();
          const description = issue.querySelector('.card-excerpt').textContent;
          const categoryName = category.section.querySelector('h2').textContent;
          const haystack = [title, description, categoryName, issue.dataset.search].join(' ').toLocaleLowerCase();
          if (!terms.every(term => haystack.includes(term))) continue;
          count++;
          const item = document.createElement('li');
          const link = document.createElement('a');
          link.href = issue.querySelector('a').href;
          const img = document.createElement('img');
          img.src = issue.querySelector('source').dataset.small;
          img.alt = '';
          img.width = 64;
          img.height = 80;
          img.loading = 'lazy';
          const text = document.createElement('span');
          const heading = document.createElement('strong');
          const detail = document.createElement('small');
          const excerpt = document.createElement('small');
          heading.textContent = title;
          detail.textContent = categoryName;
          excerpt.textContent = description;
          text.append(heading, detail, excerpt);
          link.append(img, text);
          item.append(link);
          list.append(item);
        }
      }
      document.querySelector('#result-count').textContent = count ? count + (count === 1 ? ' article' : ' articles') : 'No articles found. Try a different topic or fewer words.';
    }
    query.addEventListener('input', search);
    clear.addEventListener('click', () => {
      query.value = '';
      search();
      query.focus();
    });
    for (const pill of pills) {
      pill.addEventListener('click', event => {
        if (!mobile.matches) return;
        event.preventDefault();
        if (searchActive) {
          query.value = '';
          search();
        }
        const category = categories.find(c => '#' + c.section.id === pill.hash);
        holdFocus(500);
        if (category) {
          activate(category);
          category.section.scrollIntoView({ block: 'start', behavior: motion.matches ? 'instant' : 'smooth' });
        } else {
          activate(null);
          window.scrollTo({ top: 0, behavior: motion.matches ? 'instant' : 'smooth' });
        }
      });
    }
    const chromeObserver = new ResizeObserver(() => {
      if (!mobile.matches) return;
      const navHeight = brandBar()?.getBoundingClientRect().height ?? 0;
      document.documentElement.style.setProperty('--nav-height', navHeight + 'px');
      document.documentElement.style.setProperty('--topics-height', topics.getBoundingClientRect().height + 'px');
      scheduleFocus();
    });
    const observeNav = () => {
      if (brandBar()) chromeObserver.observe(brandBar());
    };
    observeNav();
    new MutationObserver(observeNav).observe(document.body, { childList: true });
    chromeObserver.observe(topics);
    window.addEventListener('scroll', () => {
      if (!mobile.matches) return;
      const delta = window.scrollY - lastScrollY;
      if (Math.abs(delta) > 1) scrollDirection = Math.sign(delta);
      lastScrollY = window.scrollY;
      scheduleFocus();
    }, { passive: true });
    window.addEventListener('resize', scheduleFocus, { passive: true });
    viewport?.addEventListener('resize', scheduleFocus, { passive: true });
    viewport?.addEventListener('scroll', scheduleFocus, { passive: true });
    window.addEventListener('pointerdown', releaseFocusHold, { passive: true });
    window.addEventListener('wheel', releaseFocusHold, { passive: true });
    document.addEventListener('focusout', event => {
      if (active?.panel.contains(event.target)) scheduleFocus();
    });
    scheduleFocus();


    function syncLayout() {
      const enabled = mobile.matches;
      document.documentElement.classList.toggle('is-magazine', enabled);
      imageObserver.disconnect();
      active = null;
      interacting = false;
      searchActive = false;
      library.hidden = false;
      results.hidden = true;
      query.value = '';
      clear.hidden = true;
      pills.forEach(pill => pill.removeAttribute('aria-current'));
      for (const category of categories) {
        category.section.classList.remove('is-active');
        category.near = false;
        for (const issue of category.issues) {
          const link = issue.querySelector('.u-cover');
          const image = issue.querySelector('img');
          const title = issue.querySelector('.card-title').textContent.trim();
          const printed = link.querySelector('.u-cover-title').textContent.trim();
          const label = printed === title ? title : printed + ' — ' + title;
          const masthead = link.querySelector('.u-masthead').textContent;
          link.setAttribute('aria-label', enabled ? masthead + ' ' + label : 'Read: ' + title);
          if (!image.dataset.originalAlt) image.dataset.originalAlt = image.alt;
          image.alt = enabled && image.dataset.coverAlt ? image.dataset.coverAlt : image.dataset.originalAlt;
          if (!enabled) {
            issue.hidden = false;
            link.removeAttribute('aria-description');
            link.removeAttribute('aria-current');
            image.loading = 'lazy';
            const source = issue.querySelector('source');
            source.srcset = source.dataset.preview;
            const state = requests.get(image);
            if (state) {
              state.pending = false;
              state.attempts = 0;
            }
            link.classList.remove('is-loading', 'is-unavailable');
          }
        }
        if (enabled) {
          update(category);
          imageObserver.observe(category.rack);
        }
      }
      if (enabled) {
        markPill(null);
        scheduleFocus();
      }
    }
    mobile.addEventListener('change', syncLayout);
    syncLayout();
  }
})();
