// widgets/chatWidget.js
// Client-facing chat bubble for your HTML app (modular Firebase).
// Uses ./firebase/firebaseInit.js (auth, db)

import { auth, db } from './firebase/firebaseInit.js';
import {
  collection, doc, getDocs, setDoc, addDoc, updateDoc, query, where,
  orderBy, limit, onSnapshot, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js';
import { signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js';

const DEFAULTS = {
   brand: { name: 'Handy People', primary: '#10B981', primaryDark: '#059669' },
   position: 'right',
   greeting: 'Hi! Need a hand? Chat with us.',
   hoursNote: 'Leave your message and expect a timely reply 8am–8pm PT.',
   signedOutBehavior: 'anon', // 'anon' | 'hide' | 'route'
   signedOutRoute: '/login',
   requireGuestConsent: true,   // ask before creating anon
   onRequestGuest: null         // async () => boolean; return true to proceed
 };

export function initChatWidget(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  cfg.brand = { ...DEFAULTS.brand, ...(options.brand || {}) };

  // ---- styles
  const css = `
    .hpchat-bubble{position:fixed;${cfg.position==="left"?"left:20px;":"right:20px;"}bottom:20px;width:56px;height:56px;border-radius:999px;background:${cfg.brand.primary};color:#fff;display:grid;place-items:center;box-shadow:0 10px 25px rgba(0,0,0,.18);cursor:pointer;z-index:999999;transition:transform .15s,background .2s}
    .hpchat-bubble:hover{background:${cfg.brand.primaryDark};transform:translateY(-1px)}
    .hpchat-badge{position:absolute;top:-4px;left:-4px;min-width:18px;height:18px;padding:0 6px;background:#EF4444;color:#fff;border-radius:10px;font:700 11px/18px Inter,system-ui,Segoe UI,Roboto,Arial}
    .hpchat-panel{position:fixed;${cfg.position==="left"?"left:20px;":"right:20px;"}bottom:90px;width:340px;max-width:94vw;height:480px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 18px 40px rgba(2,8,23,.25);display:none;flex-direction:column;z-index:999999;border:1px solid rgba(16,185,129,.15)}
    .hpchat-header{background:${cfg.brand.primary};color:#fff;padding:12px 14px;font:600 14px/1.2 Inter,system-ui,Segoe UI,Roboto,Arial;display:flex;align-items:center;justify-content:space-between}
    .hpchat-title{display:flex;gap:8px;align-items:center}
    .hpchat-dot{width:8px;height:8px;border-radius:999px;background:#a7f3d0;box-shadow:0 0 10px #a7f3d0}
    .hpchat-body{background:#f8fafc;flex:1;overflow:auto;padding:10px 10px 0}
    .hpchat-msg{max-width:78%;margin:8px 0;padding:10px 12px;border-radius:14px;font:14px/1.35 Inter,system-ui,Segoe UI,Roboto,Arial;word-wrap:break-word}
    .hpchat-msg.me{background:#DCFCE7;color:#065f46;margin-left:auto;border-bottom-right-radius:6px}
    .hpchat-msg.them{background:#fff;color:#0f172a;margin-right:auto;border-bottom-left-radius:6px;border:1px solid #e2e8f0}
    .hpchat-note{color:#64748b;font:12px/1.4 Inter,system-ui,Segoe UI,Roboto,Arial;margin:6px 8px 8px}
    .hpchat-footer{padding:10px;background:#fff;border-top:1px solid #e2e8f0;display:flex;gap:8px}
    .hpchat-input{flex:1;border:1px solid #d1d5db;border-radius:10px;padding:10px 12px;outline:none;font:14px/1.2 Inter,system-ui,Segoe UI,Roboto,Arial;background:#fff}
    .hpchat-send{background:${cfg.brand.primary};color:#fff;border:0;border-radius:10px;padding:10px 14px;cursor:pointer}
    .hpchat-send:hover{background:${cfg.brand.primaryDark}}
    .hpchat-close{background:transparent;border:0;color:#fff;cursor:pointer;font-size:18px}
    .hpchat-err{background:#FEF2F2;color:#991B1B;border:1px solid #FCA5A5;margin:6px 10px 0;border-radius:10px;padding:8px 10px;font:12px/1.4 Inter,system-ui}
    .hpchat-welcome{background:#fff;color:#0f172a;margin-right:auto;border-bottom-left-radius:6px;border:1px dashed #cbd5e1;opacity:.9}
    .hpchat-welcome b{display:block;margin-bottom:4px}
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // ---- DOM
  const bubble = document.createElement('button');
  bubble.className = 'hpchat-bubble';
  bubble.setAttribute('aria-label','Open chat');
  bubble.innerHTML = `
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
      <path d="M7 9h10M7 13h7" stroke="white" stroke-width="2" stroke-linecap="round"/>
      <path d="M21 12c0 4.418-4.03 8-9 8-1.309 0-2.556-.23-3.695-.651L3 21l1.653-4.258C4.239 15.585 4 14.818 4 14c0-4.418 4.03-8 9-8s8 3.582 8 8Z" stroke="white" stroke-width="2"/>
    </svg>`;
  const badge = document.createElement('div');
  badge.className = 'hpchat-badge';
  badge.style.display = 'none';
  bubble.appendChild(badge);

  const panel = document.createElement('section');
  panel.className = 'hpchat-panel';
  panel.innerHTML = `
    <div class="hpchat-header">
      <div class="hpchat-title"><span class="hpchat-dot"></span><span>${cfg.brand.name} Support</span></div>
      <button class="hpchat-close" title="Close">×</button>
    </div>
    <div id="hpchatErr" class="hpchat-err" style="display:none;"></div>
    <div class="hpchat-body" id="hpchatBody"></div>
    <div class="hpchat-note">${cfg.greeting}<br>${cfg.hoursNote}</div>
    <div class="hpchat-footer">
      <input class="hpchat-input" id="hpchatInput" placeholder="Type your message…" maxlength="1000" />
      <button class="hpchat-send" id="hpchatSend">Send</button>
    </div>
  `;
  document.body.appendChild(bubble);
  document.body.appendChild(panel);

  const $body  = panel.querySelector('#hpchatBody');
  const $input = panel.querySelector('#hpchatInput');
  const $send  = panel.querySelector('#hpchatSend');
  const $close = panel.querySelector('.hpchat-close');
  const $err   = panel.querySelector('#hpchatErr');

  // ---- state
  let convRef = null;
  let unsubMsgs = null;
  let looking = false;   // prevents concurrent lookups/creates

  const nowTs  = () => serverTimestamp();
  const showErr = (msg) => { $err.textContent = msg; $err.style.display = 'block'; };
  const hideErr = () => { $err.style.display = 'none'; };

  // local (not saved) welcome bubble
  let welcomePinned = false;
  function showWelcome() {
    if (welcomePinned) return;
    const el = document.createElement('div');
    el.className = 'hpchat-msg them hpchat-welcome';
    el.innerHTML = `<b>Welcome!</b>${cfg.hoursNote}`;
    $body.appendChild(el);
    welcomePinned = true;
  }
  function clearWelcome() {
    if (!welcomePinned) return;
    [...$body.querySelectorAll('.hpchat-welcome')].forEach(n => n.remove());
    welcomePinned = false;
  }

  function openPanel() {
  (async () => {
    const u = auth.currentUser;

    // If signed out, decide BEFORE any auth happens
    if (!u) {
      if (cfg.signedOutBehavior === 'route') {
        window.location.href = cfg.signedOutRoute || '/login';
        return;
      }
      if (cfg.signedOutBehavior === 'hide') {
        // optionally hide the bubble too: bubble.style.display = 'none';
        return;
      }
      // 'anon' flow — ask for consent first
      if (cfg.requireGuestConsent !== false) {
        let ok = true;
        if (typeof cfg.onRequestGuest === 'function') {
          ok = await cfg.onRequestGuest();  // show your modal; return true/false
        } else {
          ok = window.confirm('Continue as Guest? You can chat without creating an account.');
        }
        if (!ok) return;
      }
    }

    // Safe to open panel now (and attach, which may anon-sign in)
    panel.style.display = 'flex';
    $input.focus();
    $body.scrollTop = $body.scrollHeight;

    // lazy auth + attach to existing conversation ONLY (no creation here)
    attachExistingConversation().catch(()=>{});
  })();
  }
  function closePanel(){ panel.style.display = 'none'; }
  bubble.addEventListener('click', openPanel);
  $close.addEventListener('click', closePanel);

  async function ensureAuth() {
    const u = auth.currentUser;
    if (u) return u;

    if (cfg.signedOutBehavior === 'route') {
      window.location.href = cfg.signedOutRoute || '/login';
      return null;
    }
    if (cfg.signedOutBehavior === 'hide') {
      bubble.style.display = 'none';
      return null;
    }
    try {
      await signInAnonymously(auth);
      return auth.currentUser;
    } catch (e) {
      console.error('[Chat] anon sign-in failed', e);
      showErr('Could not start chat (App Check / sign-in blocked). Please refresh or try again.');
      return null;
    }
  }

  // ONLY finds & subscribes if a convo exists; does NOT create.
  async function attachExistingConversation() {
    if (looking || convRef) return;
    looking = true;
    hideErr();

    const u = await ensureAuth();
    if (!u) { looking = false; return; }

    const ownerField = u.isAnonymous ? 'visitorId' : 'clientId';
    try {
      const qOpen = query(
        collection(db, 'conversations'),
        where(ownerField, '==', u.uid),
        where('isOpen', '==', true),
        limit(1)
      );
      const qs = await getDocs(qOpen);

      if (!qs.empty) {
        convRef = doc(db, 'conversations', qs.docs[0].id);
        clearWelcome();
        subscribeMessages();
      } else {
        // No conversation yet — just show local welcome
        showWelcome();
      }
    } catch (e) {
      console.error('[Chat] attachExistingConversation failed:', e);
      if (e.code === 'permission-denied') {
        showErr('Permission denied reading conversation. Check Firestore rules for /conversations.');
      } else {
        showErr('Could not load previous messages.');
      }
    } finally {
      looking = false;
    }
  }

  // Create (only when needed) then subscribe.
  async function createConversationIfMissing() {
    if (convRef || looking) return;
    looking = true;
    hideErr();

    const u = await ensureAuth();
    if (!u) { looking = false; return; }

    const ownerField = u.isAnonymous ? 'visitorId' : 'clientId';

    // Double-check not already created between click and send
    try {
      const qOpen = query(
        collection(db, 'conversations'),
        where(ownerField, '==', u.uid),
        where('isOpen', '==', true),
        limit(1)
      );
      const qs = await getDocs(qOpen);
      if (!qs.empty) {
        convRef = doc(db, 'conversations', qs.docs[0].id);
        subscribeMessages();
        return;
      }
    } catch {}

    // Create brand new conversation
    try {
      convRef = doc(collection(db, 'conversations'));
      await setDoc(convRef, {
        isOpen: true,
        role: 'client',
        source: 'web',
        clientId: u.isAnonymous ? null : u.uid,
        visitorId: u.isAnonymous ? u.uid : null,
        participants: { adminIds: [] }, // required by your rules
        createdAt: nowTs(),
        updatedAt: nowTs(),
        threadStartAt: nowTs(),
        lastMessage: 'New conversation started',
        pagePath: location.pathname
      });
      await addDoc(collection(convRef, 'messages'), {
        type: 'system',
        text: 'Client started a new conversation.',
        createdAt: nowTs(),
      });
      clearWelcome();
      subscribeMessages();
    } catch (e) {
      console.error('[Chat] createConversation failed:', e);
      if (String(e?.message || '').includes('FAILED_PRECONDITION') &&
          String(e?.message || '').includes('index')) {
        showErr('Chat needs a Firestore index (ownerId + isOpen). Create the suggested index link from the console.');
      } else if (e.code === 'permission-denied') {
        showErr('Permission denied creating conversation. Check Firestore rules for /conversations.');
      } else {
        showErr('Something went wrong starting the chat. Please retry.');
      }
    } finally {
      looking = false;
    }
  }

  function renderMsg(data, isMe) {
    const el = document.createElement('div');
    el.className = `hpchat-msg ${isMe ? 'me' : 'them'}`;
    el.textContent = data.text || '';
    return el;
  }

  function subscribeMessages() {
    if (!convRef) return;
    if (unsubMsgs) unsubMsgs();

    const msgsQ = query(
      collection(convRef, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(200)
    );

    unsubMsgs = onSnapshot(
      msgsQ,
      (qs) => {
        $body.innerHTML = '';
        hideErr();

        let unread = 0;
        const myId = auth.currentUser?.uid;

        qs.forEach((snap) => {
          const m = snap.data();
          const type = m.type || 'text';
          const mine = m.senderId === myId;

          if (type !== 'system' && !mine) {
            const readBy = m.readBy || {};
            if (!readBy[myId]) unread++;
          }
          $body.appendChild(renderMsg(m, mine));
        });

        if (unread > 0) {
          badge.textContent = unread > 99 ? '99+' : String(unread);
          badge.style.display = 'block';
        } else {
          badge.style.display = 'none';
        }

        setTimeout(() => { $body.scrollTop = $body.scrollHeight; }, 0);
      },
      (err) => {
        console.error('[Chat] subscribeMessages error:', err);
        if (err.code === 'permission-denied') {
          showErr('Permission denied reading messages. Check Firestore rules for /conversations/{id}/messages.');
        } else {
          showErr('Could not load messages.');
        }
      }
    );
  }

  async function sendText() {
  const text = ($input.value || '').trim();
  if (!text) return;

  // If attachExistingConversation() is running, wait for it
  while (looking) { await new Promise(r => setTimeout(r, 50)); }

  if (!convRef) {
    await createConversationIfMissing();
    if (!convRef) return; // creation failed
  }

    $input.value = '';
    const u = auth.currentUser;
    if (!u) { showErr('Not signed in. Please refresh and try again.'); return; }

    const ts = nowTs();

    try {
      await addDoc(collection(convRef, 'messages'), {
        type: 'text',
        text,
        senderId: u.uid,
        createdAt: ts,
        deliveredTo: {},
        readBy: {}
      });
      await updateDoc(convRef, { lastMessage: text, updatedAt: ts });
      hideErr();
    } catch (e) {
      console.error('[Chat] send failed:', e);
      if (e.code === 'permission-denied') {
        showErr('Permission denied sending message. Verify Firestore rules for messages (owner/role check).');
      } else {
        showErr('Could not send message. Please try again.');
      }
    }
  }

  $send.addEventListener('click', sendText);
  $input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendText(); }
  });

  // Link anon → real client after login (if user signs in later)
  onAuthStateChanged(auth, async (u) => {
    if (!u || !convRef) return;
    if (!u.isAnonymous) {
      try {
        await updateDoc(convRef, { clientId: u.uid, visitorId: null });
      } catch (e) {
        console.warn('[Chat] could not relink anon→client on conv:', e);
      }
    }
  });

  // IMPORTANT: do NOT auto-create or even auto-attach on page load anymore.
  // We only attach when the bubble opens; and only create when the user sends.
}