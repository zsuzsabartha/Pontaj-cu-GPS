import React from 'react';

interface BioeelLogoProps {
  className?: string;
}

const BioeelLogo: React.FC<BioeelLogoProps> = ({ className = 'h-8' }) => {
  const logoSrc = `${import.meta.env.BASE_URL || '/pontaj/'}bioeel-logo.svg`;
  return (
    <img
      src={logoSrc}
      alt="Bioeel Logo"
      className={`${className} object-contain filter dark:invert-[48%] dark:sepia-[79%] dark:saturate-[2476%] dark:hue-rotate-[114deg] dark:brightness-[118%] dark:contrast-[119%]`}
    />
  );
};

export default BioeelLogo;
