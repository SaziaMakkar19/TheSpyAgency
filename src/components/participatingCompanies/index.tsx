"use client"

import { Scratch } from '@/components/icons/scratch';

import Image from 'next/image';
import { participatingCompanies } from '@/data/landing-data';
import { Box, Container, Section } from '@/components/layout/index';

export function ParticipatingCompanies() {
  return (
    <Section
      id="trusted-partners"
      className=" pt-16 bg-slate-50 lg:pt-[140px] py-4 lg:py-[70px] font-geist"
    >
      <Container className="max-w-[120rem] md:px-8 3xl:px-40 px-4">
        <Box className="mb-7 lg:mb-16">
          <h2 className="text-center mb-0.5 text-custom-black text-xl md:text-2xl lg:leading-[1.4] lg:text-[32px] font-bold">
            Active Co-Op Networks
          </h2>
          <Scratch className="lg:w-[370px] w-[264px] lg:mt-2 h-1.5 lg:h-2 mx-auto" />
        </Box>
        {/*
          Native CSS marquee (was react-fast-marquee). The track holds two
          copies of the logo set and translateX(-50%) loops seamlessly.
          Wide screens (≥1500px): logos fit, so the track is static and
          centered with the duplicate copy hidden. Reduced motion: static.
          Behavior lives in globals.css (.marquee-track / .marquee-dup).
        */}
        <div className="overflow-hidden">
          <div className="marquee-track flex w-max items-center">
            {participatingCompanies.map((partner, idx) => (
              <Box
                key={`trusted-partners-${idx}`}
                className="lg:mx-[43px] mx-6 flex items-center"
              >
                <Image
                  src={partner.image}
                  alt={partner.title}
                  width={160}
                  height={44}
                  className="w-auto h-7 sm:h-8 md:h-9 lg:h-11 3xl:h-[50px]"
                />
              </Box>
            ))}
            {participatingCompanies.map((partner, idx) => (
              <Box
                key={`trusted-partners-dup-${idx}`}
                aria-hidden="true"
                className="marquee-dup lg:mx-[43px] mx-6 flex items-center"
              >
                <Image
                  src={partner.image}
                  alt={partner.title}
                  width={160}
                  height={44}
                  className="w-auto h-7 sm:h-8 md:h-9 lg:h-11 3xl:h-[50px]"
                />
              </Box>
            ))}
          </div>
        </div>
      </Container>
    </Section>
  );
}
