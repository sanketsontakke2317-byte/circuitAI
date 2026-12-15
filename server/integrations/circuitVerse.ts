export interface CircuitVerseProjectSummary {
  id: string;
  name: string;
  description: string;
  author: string;
  viewCount: number;
  imageUrl?: string;
  projectUrl: string;
  embedUrl: string;
}

export function extractCircuitVerseId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Direct numeric ID
  if (/^\d+$/.test(trimmed)) {
    return trimmed;
  }

  // Embed URL: https://circuitverse.org/simulator/embed/<id>
  const embedMatch = trimmed.match(/circuitverse\.org\/simulator\/embed\/([a-zA-Z0-9_-]+)/i);
  if (embedMatch?.[1]) return embedMatch[1];

  // Project URL: https://circuitverse.org/users/<uid>/projects/<slug-or-id>
  const projMatch = trimmed.match(/circuitverse\.org\/(?:users\/[^/]+\/)?projects\/([a-zA-Z0-9_-]+)/i);
  if (projMatch?.[1]) return projMatch[1];

  return null;
}

export function buildCircuitVerseEmbedUrl(projectIdOrSlug: string): string {
  return `https://circuitverse.org/simulator/embed/${encodeURIComponent(projectIdOrSlug.trim())}`;
}

export async function fetchCircuitVerseProjects(
  query = '',
  page = 1,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; projects: CircuitVerseProjectSummary[] } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const cleanQ = query.trim();
    const url = cleanQ
      ? `https://api.circuitverse.org/api/v1/projects/search?q=${encodeURIComponent(cleanQ)}&page[number]=${page}&page[size]=12`
      : `https://api.circuitverse.org/api/v1/projects?page[number]=${page}&page[size]=12`;

    const resp = await fetchImpl(url, {
      headers: {
        Accept: 'application/vnd.api+json, application/json',
        'User-Agent': 'CircuitAI/1.0',
      },
      signal: controller.signal,
    });

    if (!resp.ok) {
      return {
        ok: false,
        error: `CircuitVerse API returned HTTP ${resp.status}. You can still paste any CircuitVerse project URL or ID directly.`,
      };
    }

    const payload = (await resp.json()) as {
      data?: Array<{
        id: string;
        attributes?: {
          name?: string;
          description?: string;
          author_name?: string;
          view?: number;
          image_preview?: { url?: string };
          slug?: string;
        };
      }>;
    };

    const items = Array.isArray(payload?.data) ? payload.data : [];
    const projects: CircuitVerseProjectSummary[] = items.map((item) => {
      const attrs = item.attributes || {};
      const id = String(item.id);
      const slugOrId = attrs.slug || id;
      return {
        id,
        name: attrs.name || `CircuitVerse Project #${id}`,
        description: attrs.description || 'Interactive digital logic circuit on CircuitVerse.',
        author: attrs.author_name || 'CircuitVerse Community',
        viewCount: Number(attrs.view ?? 0),
        imageUrl: attrs.image_preview?.url,
        projectUrl: `https://circuitverse.org/simulator/embed/${encodeURIComponent(slugOrId)}`,
        embedUrl: buildCircuitVerseEmbedUrl(id),
      };
    });

    return { ok: true, projects };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Unable to reach api.circuitverse.org (${msg}). You can still paste a CircuitVerse project URL or ID directly.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
