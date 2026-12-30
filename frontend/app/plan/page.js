import { Suspense } from "react";
import PlanWorkspace from "../../components/PlanWorkspace";

export const metadata = {
  title: "Plan",
  description: "Review worthwhile content opportunities and choose the narrative direction before generation.",
};

export default function PlanPage() {
  return <Suspense fallback={null}><PlanWorkspace /></Suspense>;
}
