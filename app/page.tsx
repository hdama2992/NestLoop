import type { Metadata } from "next";
import { NestlyApp } from "./NestlyApp";

export const metadata: Metadata = {
  title: "Nestly — Rooms inside real, running homes",
  description:
    "Find a room, understand the household, and complete the replacement in one trusted loop.",
};

export default function Home() {
  return <NestlyApp />;
}
