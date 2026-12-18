'use client';

import { supabase, supabaseConfigured } from './supabase-browser';

/**
 * Urdu speech from the ERP's server (Microsoft Azure). Used where the browser has no Urdu voice of its own,
 * such as Chrome on Windows, so reminders sound the same everywhere.
 */
let available: Promise<boolean> | null = null;
const clips = new Map<string, Promise<string>>();

/** Whether the server has a speech key set up. Asked once per visit. */
export function serverSpeechAvailable() {
  if (!supabaseConfigured) return Promise.resolve(false);
  available ??= fetch('/api/speech', { cache: 'no-store' })
    .then(response => response.ok ? response.json() as Promise<{ available?: boolean }> : {})
    .then(body => Boolean((body as { available?: boolean }).available))
    .catch(() => false);
  return available;
}

/** Fetches the spoken text as audio and returns a playable URL. Each sentence is fetched once per visit. */
export function serverSpeechClip(text: string) {
  let clip = clips.get(text);
  if (!clip) {
    clip = (async () => {
      const { data } = await supabase().auth.getSession();
      if (!data.session) throw new Error('Sign in again.');
      const response = await fetch('/api/speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error('The Urdu voice is not available right now.');
      return URL.createObjectURL(await response.blob());
    })();
    clips.set(text, clip);
    clip.catch(() => clips.delete(text));
  }
  return clip;
}
