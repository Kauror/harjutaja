import KorrutusmangApp from '@/app/components/korrutusmang/KorrutusmangApp';
import '@/app/components/korrutusmang/korrutusmang.css';

// Kaspar's Korrutusmäng map. The card that leads here is shown only when the
// parent has turned the game on for Kaspar (exercise visibility settings).
export default function KasparKorrutusmangPage() {
  return <KorrutusmangApp learner='kaspar' />;
}
