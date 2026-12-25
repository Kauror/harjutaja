import KorrutusmangApp from '@/app/components/korrutusmang/KorrutusmangApp';
import '@/app/components/korrutusmang/korrutusmang.css';

// Janne's Korrutusmäng map. The card that leads here is shown only when the
// parent has turned the game on for Janne (exercise visibility settings).
export default function JanneKorrutusmangPage() {
  return <KorrutusmangApp learner='janne' />;
}
