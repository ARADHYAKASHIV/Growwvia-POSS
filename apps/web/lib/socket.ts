'use client';

import { useEffect } from 'react';
import { io } from 'socket.io-client';

export function useRealtimeEvents(events: string[], onEvent: () => void) {
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const socket = io(url, { withCredentials: true, transports: ['websocket', 'polling'] });

    for (const ev of events) {
      socket.on(ev, onEvent);
    }
    socket.on('connect', onEvent);

    return () => {
      for (const ev of events) {
        socket.off(ev, onEvent);
      }
      socket.off('connect', onEvent);
      socket.disconnect();
    };
  }, [events.join(','), onEvent]);
}
