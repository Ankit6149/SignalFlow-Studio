import { Suspense } from "react";
import VoiceWorkspace from "../../components/VoiceWorkspace";

export const metadata = {
  title: "Voice",
  description: "Define explicit identity, desired perception, voice, boundaries and platform expression for SignalFlow generation.",
};

export default function VoicePage() {
  return <Suspense fallback={null}><VoiceWorkspace /></Suspense>;
}
