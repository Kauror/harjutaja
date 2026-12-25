import LogicRunner from '@/app/components/logic/LogicRunner';

// Kaspar's Nuputamine (logic puzzles). The card that leads here is shown only
// when the parent has turned the exercise on for Kaspar.
export default function KasparLogicPage() {
  return <LogicRunner learner='kaspar' />;
}
