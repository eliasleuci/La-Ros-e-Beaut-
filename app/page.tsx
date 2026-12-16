"use client";

import { MarbleBackground } from '@/components/site/MarbleBackground';
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { MobileActionBar } from "@/components/site/MobileActionBar";
import { HeroSection } from "@/components/home/HeroSection";
import { TreatmentsCatalog } from "@/components/home/TreatmentsCatalog";
import { BookingCta } from "@/components/home/BookingCta";
import { TeamSection } from "@/components/public/TeamSection";
import { GallerySection } from "@/components/public/GallerySection";
import { ReviewsSection } from "@/components/public/ReviewsSection";
import { FAQSection } from "@/components/public/FAQSection";

export default function Home() {
  return (
    <div className="relative isolate min-h-screen">
      <MarbleBackground />
      <SiteHeader />
      <main>
        <HeroSection />
        <TreatmentsCatalog />
        <TeamSection />
        <GallerySection />
        <ReviewsSection />
        <FAQSection />
        <BookingCta />
      </main>
      <SiteFooter />
      <MobileActionBar />
    </div>
  );
}
