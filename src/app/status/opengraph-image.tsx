import { ogCard, OG_SIZE } from "@/lib/og";

export const alt = "StealthBridge system status";
export const size = OG_SIZE;
export const contentType = "image/png";
export default function Image() {
  return ogCard("Status", ["System status.", "Live, from your browser."]);
}
