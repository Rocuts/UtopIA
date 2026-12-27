import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { CTA } from '@/components/sections/CTA';
import { FAQ } from '@/components/sections/FAQ';
import { Hero } from '@/components/sections/Hero';
import { Methodology } from '@/components/sections/Methodology';
import { Services } from '@/components/sections/Services';

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Hero />
        <Services />
        <Methodology />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </>
  );
}
