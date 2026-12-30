'use client';

import { useEffect } from 'react';
import { io } from 'socket.io-client';

export function getSocketUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (!configured || (configured.includes('localhost') && host !== 'localhost' && host !== '127.0.0.1')) {
      return `${window.location.protocol}//${host}:4000`;
    }
  }
  return configured || 'http://localhost:4000';
}

export function useRealtimeEvents(events: string[], onEvent: () => void) {
  useEffect(() => {
    const socket = io(getSocketUrl(), {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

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
