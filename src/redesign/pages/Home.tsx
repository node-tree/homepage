import React, { Suspense, lazy, useEffect } from 'react';
import NtPage from '../components/NtPage';
import { pageSeo } from '../seo';
import '../home/home.css';

// 첫 화면 = 수의보 〈열지 않는 서곡〉 원상(동심 · 밤굿, 작가 채택 2026-12-03). 지난 다라니 판은 /dharani.
const SuuiboPlate = lazy(() => import('../home/suuibo/SuuiboPlate'));

const Home: React.FC = () => {
  useEffect(() => {
    document.body.dataset.homePalette = 'bamgut';
    return () => { delete document.body.dataset.homePalette; };
  }, []);
  return (
    <NtPage
      path="/"
      {...pageSeo('/')}
      hero={
        <section className="hero-slot hero-slot--full home-slot">
          <Suspense fallback={<div className="home-plate" aria-hidden />}>
            <SuuiboPlate />
          </Suspense>
        </section>
      }
    >
      {null}
    </NtPage>
  );
};

export default Home;
