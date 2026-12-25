import KorrutusmangApp from '@/app/components/korrutusmang/KorrutusmangApp';
import '@/app/components/korrutusmang/korrutusmang.css';

// Janne's Arvutusmäng map: adding and subtracting within 20, on the
// Korrutusmäng engine. The card that leads here is shown only when the parent
// has turned the game on for Janne (exercise visibility settings).
export default function JanneArvutusmangPage() {
  return <KorrutusmangApp learner='janne' game='arvutus' />;
}
