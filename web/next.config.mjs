/** Static export, embedded into the Go server (make web). `next dev` proxies the API to a local server. */
const dev = process.env.NODE_ENV === "development";
const nextConfig = {
  ...(dev
    ? { rewrites: async () => [{ source: "/v1/:path*", destination: `${process.env.API_URL || "http://localhost:8080"}/v1/:path*` }] }
    : { output: "export" }),
  trailingSlash: !dev,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};
export default nextConfig;
