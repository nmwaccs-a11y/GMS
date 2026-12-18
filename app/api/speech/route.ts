import { HttpError, failure, requireStaff } from '@/lib/supabase-server';
import { azureSpeechSsml } from '@/lib/urdu-speech';

export const dynamic = 'force-dynamic';

/**
 * Urdu speech from Microsoft Azure (the same natural voices Edge uses), so reminders sound the same in
 * every browser. Needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in Vercel; without them the app uses the
 * browser's own voice where it has one.
 */
function settings() {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  return key && region ? { key, region, voice: process.env.AZURE_SPEECH_VOICE || 'ur-PK-UzmaNeural' } : null;
}

/** Tells the app whether server speech is set up. Reveals nothing else. */
export async function GET() {
  return Response.json({ available: settings() !== null });
}

/** Returns the spoken text as MP3 for signed-in staff. */
export async function POST(request: Request) {
  try {
    const config = settings();
    if (!config) throw new HttpError(503, 'Urdu voice is not set up: add AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in Vercel.');
    await requireStaff(request);
    const body = await request.json().catch(() => ({}));
    const text = String(body.text ?? '').trim();
    if (!text || text.length > 600) throw new HttpError(400, 'Give the text to read, up to 600 characters.');
    const response = await fetch(`https://${config.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': config.key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'gms-erp',
      },
      body: azureSpeechSsml(text, config.voice),
    });
    if (!response.ok) {
      console.error('Azure speech failed', response.status, await response.text().catch(() => ''));
      throw new HttpError(502, 'The Urdu voice service did not answer. Try again later.');
    }
    return new Response(await response.arrayBuffer(), {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (error) {
    return failure(error);
  }
}
