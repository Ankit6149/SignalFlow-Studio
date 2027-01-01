import { Suspense } from "react";
import TodayWorkspace from "../../components/TodayWorkspace";

export const metadata = {
  title: "Today",
  description: "Review only the exact content decisions that need your judgment.",
};

export default function TodayPage() {
  return <Suspense fallback={null}><TodayWorkspace /></Suspense>;
}
