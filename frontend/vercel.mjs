const backendOrigin = process.env.RENDER_API_ORIGIN;

if (!backendOrigin || !URL.canParse(backendOrigin)) {
  throw new Error("RENDER_API_ORIGIN must be set to the HTTPS Render API origin.");
}

const url = new URL(backendOrigin);
if (
  url.protocol !== "https:" ||
  url.username ||
  url.password ||
  url.pathname !== "/" ||
  url.search ||
  url.hash
) {
  throw new Error("RENDER_API_ORIGIN must be an HTTPS origin without credentials or a path.");
}

export const config = {
  rewrites: [
    { source: "/api/:path*", destination: `${url.origin}/api/:path*` },
  ],
};
