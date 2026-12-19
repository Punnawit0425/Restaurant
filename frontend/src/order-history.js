// ---------------------------------------------------------------------------
// ประวัติบิล — the past, for the screens that report on it
// ---------------------------------------------------------------------------
// The pushed state carries only the live slice of `orders`: every open bill plus
// anything opened or settled today (liveOrders in backend/order-merge.js). That
// is all the customer page, the staff board and the kitchen act on, and it keeps
// each push small. The owner's สรุป / แดชบอร์ด / บิล tabs and สถิติเมนู look
// back over months, so they fetch the full history once
// (GET /api/orders/history) and lay the live slice over it.
//
// The live slice is not only laid over the history, it is remembered: a bill
// leaves the slice when the working day turns over at 06:00, and the history
// fetched earlier may hold an older copy of it (still open, say, if it was paid
// after the fetch). Keeping the last live copy of every bill seen since the
// fetch means a long-open owner screen never falls back to that older copy.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchOrderHistory } from './api';

const RETRY_MS = 30000;

// History with newer copies laid over it, by bill id. A bill keeps its place
// in the history's order; one the history lacks is added at the end. Bills that
// รวมบิล folded into another (named in some bill's absorbedIds) are dropped, as
// the server drops them.
export function mergeOrderHistory(history, newer) {
  const byId = new Map();
  const noId = [];
  for (const o of [...(history || []), ...(newer || [])]) {
    if (o?.id) byId.set(o.id, o);
    else if (o) noId.push(o);
  }
  const all = [...noId, ...byId.values()];
  const absorbed = new Set(all.flatMap((o) => (Array.isArray(o?.absorbedIds) ? o.absorbedIds : [])));
  return absorbed.size ? all.filter((o) => !absorbed.has(o?.id)) : all;
}

// The full order list for a reporting screen, as { orders, status }. Until the
// history arrives (or while it cannot be fetched) `orders` is just the live
// slice, so the screen still shows today — and `status` says so, because a
// chart drawn from today's bills alone shows every earlier day with no sales
// against its real outgoings: a month of losses that never happened.
//   status — 'off' (not a reporting role) | 'loading' | 'ready' | 'error'
//            ('error' keeps retrying unless the server refused outright).
// `onError` is told once per failure streak; `onAuthError` when the server says
// the session is gone (401), which no retry can fix.
export function useOrderHistory(enabled, liveOrders, onError, onAuthError) {
  const [history, setHistory] = useState(null);
  const [failed, setFailed] = useState(false);
  // Latest live copy of every bill seen since the history was fetched.
  const seenRef = useRef(new Map());
  const onErrorRef = useRef(onError);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);
  const onAuthErrorRef = useRef(onAuthError);
  useEffect(() => { onAuthErrorRef.current = onAuthError; }, [onAuthError]);

  useEffect(() => {
    if (!enabled) {
      setHistory(null);
      setFailed(false);
      seenRef.current = new Map();
      return undefined;
    }
    let alive = true;
    let timer = null;
    let warned = false;
    const load = () => {
      fetchOrderHistory()
        .then((orders) => {
          if (!alive) return;
          seenRef.current = new Map();
          setHistory(orders);
          setFailed(false);
        })
        .catch((err) => {
          if (!alive) return;
          console.error('[history] Could not load the order history:', err);
          setFailed(true);
          if (err?.status === 401) {
            onAuthErrorRef.current?.(err);
            return;
          }
          if (!warned) {
            warned = true;
            onErrorRef.current?.(err);
          }
          // A refusal (signed out, wrong role) will not change by retrying.
          if (err?.status === 401 || err?.status === 403) return;
          timer = setTimeout(load, RETRY_MS);
        });
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled]);

  const orders = useMemo(() => {
    if (!enabled) return liveOrders;
    for (const o of liveOrders || []) {
      if (o?.id) seenRef.current.set(o.id, o);
    }
    if (!history) return liveOrders;
    return mergeOrderHistory(history, [...seenRef.current.values()]);
  }, [enabled, history, liveOrders]);

  // A history already in hand stays 'ready' through a later failure: it is
  // still the full past, kept current by the pushes.
  const status = !enabled ? 'off' : history ? 'ready' : failed ? 'error' : 'loading';
  return { orders, status };
}
