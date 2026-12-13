import { GitHubError, suggestRepos } from "@/lib/github";

/**
 * Public repositories matching what was typed (`?q=name` or `?q=owner/name`),
 * for suggestions in Write's Compare form and file picker.
 */
export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").slice(0, 200);
  try {
    const repos = await suggestRepos(q);
    return Response.json(
      {
        repos: repos.map((r) => ({
          owner: r.owner,
          name: r.name,
          description: r.description,
          stars: r.stars,
          defaultBranch: r.defaultBranch,
        })),
      },
      { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=600" } },
    );
  } catch (e) {
    if (e instanceof GitHubError) {
      return Response.json({ error: e.message }, { status: e.kind === "rate_limited" ? 429 : 502 });
    }
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
