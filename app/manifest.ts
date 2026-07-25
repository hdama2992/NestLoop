import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NestLoop",
    short_name: "NestLoop",
    description:
      "Find compatible rooms inside real, occupied homes and fill household vacancies.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbfaf5",
    theme_color: "#184f3d",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
