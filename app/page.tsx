import type { Metadata } from "next";
import { NestLoopApp } from "./NestLoopApp";

export const metadata: Metadata = {
  title: "NestLoop — Rooms inside real, running homes",
  description:
    "Find a room, understand the household, and complete the replacement in one trusted loop.",
};

export default function Home() {
  return <NestLoopApp />;
}
