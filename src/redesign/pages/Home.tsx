import React, { Suspense, lazy, useEffect } from 'react';
import NtPage from '../components/NtPage';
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
      title="NODE TREE · 사라진 것들이 돌아오는 방식"
      description="뉴미디어 아티스트 듀오 이화영·정강현. 내버려진 사물, 끊긴 이야기, 연고 없는 땅 곁에 머물며 재배치하고 다시 발화하게 한다. 충남 부여."
      keywords="NODE TREE, 노드트리, 이화영, 정강현, 공생직조, 이물, 위성악보, 미디어아트, 부여"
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
