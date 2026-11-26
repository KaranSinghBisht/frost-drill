// Injected into the recorded page only. Adds a visible pointer, captions and
// two full-screen cards. The application underneath is the unmodified build.
(() => {
  const css = `
    #demo-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; width: 26px; height: 26px; pointer-events: none; will-change: transform; filter: drop-shadow(0 2px 5px #000a); }
    .demo-ripple { position: fixed; z-index: 2147483646; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; border: 2px solid #f27645; pointer-events: none; animation: demo-ripple 520ms cubic-bezier(.2,.7,.2,1) forwards; }
    @keyframes demo-ripple { to { transform: scale(4.2); opacity: 0; } }
    #demo-caption { position: fixed; left: 50%; bottom: 30px; z-index: 2147483645; transform: translateX(-50%); width: max-content; max-width: 980px; padding: 13px 26px; background: #0c0d0bf2; border: 1px solid #4b543f; border-radius: 4px; color: #f3f1ea; font: 600 21px/1.4 'Manrope Variable', sans-serif; letter-spacing: -.01em; text-align: center; pointer-events: none; opacity: 0; transition: opacity 180ms ease; box-shadow: 0 10px 40px #000a; text-wrap: balance; }
    #demo-caption.on { opacity: 1; }
    #demo-card { position: fixed; inset: 0; z-index: 2147483644; display: grid; place-items: center; background: #111210; pointer-events: none; opacity: 0; transition: opacity 320ms ease; }
    #demo-card.on { opacity: 1; }
    #demo-cursor { transition: opacity 200ms ease; }
    #demo-card.on ~ #demo-cursor { opacity: 0; }
    .demo-terminal { width: 1040px; border: 1px solid #4b543f; background: #181a17; box-shadow: 0 30px 90px #000c; margin-bottom: 70px; }
    .demo-terminal header { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid #353a31; font: 12px 'IBM Plex Mono', monospace; color: #a4aa9e; }
    .demo-terminal header i { width: 11px; height: 11px; border-radius: 50%; background: #4b543f; }
    .demo-terminal header span { margin-left: 10px; }
    .demo-terminal pre { margin: 0; padding: 22px 24px 26px; font: 15px/1.75 'IBM Plex Mono', monospace; color: #d7dacd; white-space: pre-wrap; overflow-wrap: anywhere; }
    .demo-terminal .prompt { color: #f27645; } .demo-terminal .ok { color: #b4d792; } .demo-terminal .dim { color: #8d9684; }
    .demo-outro { text-align: center; margin-bottom: 60px; }
    .demo-outro h1 { font: 400 190px/.94 'Anton', Impact, sans-serif; letter-spacing: -.03em; color: #eae7df; }
    .demo-outro h1 em { font-style: normal; color: #f27645; }
    .demo-outro p { font: 600 26px/1.4 'Manrope Variable', sans-serif; letter-spacing: -.03em; color: #eae7df; margin-top: 26px; }
    .demo-outro ul { list-style: none; display: flex; gap: 44px; justify-content: center; margin: 34px 0 0; padding: 0; font: 17px 'IBM Plex Mono', monospace; color: #f27645; }
    .demo-outro small { display: block; margin-top: 30px; font: 13px 'IBM Plex Mono', monospace; letter-spacing: .1em; text-transform: uppercase; color: #a4aa9e; }
  `;
  function install() {
    if (document.getElementById('demo-cursor')) return;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M4 2.5v18.2l5.1-4.6 3.5 7.6 3.2-1.5-3.5-7.5h7.2z" fill="#f3f1ea" stroke="#111210" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const caption = document.createElement('div');
    caption.id = 'demo-caption';
    const card = document.createElement('div');
    card.id = 'demo-card';
    for (const node of [cursor, caption, card]) node.setAttribute('aria-hidden', 'true');
    document.body.append(card, caption, cursor);
    document.addEventListener('mousemove', event => {
      cursor.style.transform = `translate(${event.clientX - 4}px, ${event.clientY - 2}px)`;
    }, true);
    document.addEventListener('mousedown', event => {
      const ripple = document.createElement('div');
      ripple.className = 'demo-ripple';
      ripple.style.left = `${event.clientX}px`;
      ripple.style.top = `${event.clientY}px`;
      document.body.append(ripple);
      ripple.addEventListener('animationend', () => ripple.remove());
    }, true);
  }
  window.__demo = {
    install,
    captions(cues) {
      const caption = document.getElementById('demo-caption');
      for (const cue of cues) {
        setTimeout(() => { caption.textContent = cue.text; caption.classList.add('on'); }, cue.start * 1000);
        setTimeout(() => { if (caption.textContent === cue.text) caption.classList.remove('on'); }, cue.end * 1000);
      }
    },
    card(html) {
      const card = document.getElementById('demo-card');
      if (html === null) { card.classList.remove('on'); return; }
      card.innerHTML = html;
      card.classList.add('on');
    },
    scrollTo(top, ms) {
      return new Promise(resolve => {
        const from = window.scrollY;
        const limit = document.documentElement.scrollHeight - window.innerHeight;
        const to = Math.max(0, Math.min(top, limit));
        const began = performance.now();
        const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const frame = now => {
          const t = Math.min(1, (now - began) / ms);
          window.scrollTo(0, from + (to - from) * ease(t));
          if (t < 1) requestAnimationFrame(frame); else resolve();
        };
        requestAnimationFrame(frame);
      });
    },
  };
})();
