import { ogCard, OG_SIZE } from "@/lib/og";

export const alt = "StealthBridge payment guides";
export const size = OG_SIZE;
export const contentType = "image/png";
export default function Image() {
  return ogCard("Guides", ["Private payments.", "Step by step."]);
}
