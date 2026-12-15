import { describe, expect, it } from 'vitest';
import {
  buildCircuitVerseEmbedUrl,
  extractCircuitVerseId,
  fetchCircuitVerseProjects,
} from '../server/integrations/circuitVerse';

describe('Integration #1: CircuitVerse iFrame & REST API', () => {
  it('parses CircuitVerse project URLs, embed URLs, and numeric IDs', () => {
    expect(extractCircuitVerseId('12345')).toBe('12345');
    expect(extractCircuitVerseId('https://circuitverse.org/simulator/embed/67890')).toBe('67890');
    expect(extractCircuitVerseId('https://circuitverse.org/users/342624/projects/untitled-5fc7f6d8')).toBe(
      'untitled-5fc7f6d8'
    );
    expect(extractCircuitVerseId('https://example.com/not-circuitverse')).toBeNull();
    expect(buildCircuitVerseEmbedUrl('12345')).toBe('https://circuitverse.org/simulator/embed/12345');
  });

  it('normalizes CircuitVerse JSON:API project responses and handles upstream errors', async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            {
              id: '42',
              attributes: {
                name: '4-Bit Ripple Counter',
                description: 'JK flip-flop counter',
                author_name: 'StudentA',
                view: 150,
                slug: '4-bit-ripple-counter',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as unknown as typeof fetch;

    const okRes = await fetchCircuitVerseProjects('counter', 1, mockFetch);
    expect(okRes.ok).toBe(true);
    if (!okRes.ok) return;
    expect(okRes.projects.length).toBe(1);
    expect(okRes.projects[0].name).toBe('4-Bit Ripple Counter');
    expect(okRes.projects[0].embedUrl).toBe('https://circuitverse.org/simulator/embed/42');

    const failFetch = (async () => new Response('Unavailable', { status: 503 })) as unknown as typeof fetch;
    const failRes = await fetchCircuitVerseProjects('', 1, failFetch);
    expect(failRes.ok).toBe(false);
  });
});
