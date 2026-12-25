import LogicRunner from '@/app/components/logic/LogicRunner';

// Janne's Nuputamine (logic puzzles). The card that leads here is shown only
// when the parent has turned the exercise on for Janne.
export default function JanneLogicPage() {
  return <LogicRunner learner='janne' />;
}
