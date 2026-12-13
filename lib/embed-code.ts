/** The `<iframe>` and script a site pastes to embed a post. */
export function embedCode(origin: string, postId: string): string {
  return (
    `<iframe src="${origin}/embed/posts/${postId}" width="550" height="400" ` +
    `style="border:0;width:100%;max-width:550px" loading="lazy" title="A post on OpenHub" data-openhub-embed></iframe>\n` +
    `<script async src="${origin}/embed.js"></script>`
  );
}
