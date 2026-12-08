import { useEffect, useState } from 'react';

export default function useLandingMotion(rootRef) {
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false
  );
  const [activeStep, setActiveStep] = useState(0);
  const [activeSection, setActiveSection] = useState('');

  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!preference) return;
    const change = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', change);
    return () => preference.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    document.documentElement.classList.add('lp-scroll-page');
    if (!root || typeof IntersectionObserver === 'undefined')
      return () => document.documentElement.classList.remove('lp-scroll-page');

    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            // React updates workflow class names as the active step changes.
            // Keep reveal state separate so those updates cannot hide a revealed card.
            entry.target.setAttribute('data-revealed', 'true');
            reveal.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    root.querySelectorAll('[data-reveal]').forEach((node) => reveal.observe(node));
    if (!reducedMotion) root.classList.add('lp-motion-ready');

    const sections = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting)
            setActiveSection(entry.target.dataset.navKey || entry.target.id);
      },
      { rootMargin: '-15% 0px -60% 0px' }
    );
    root.querySelectorAll('[data-nav-section]').forEach((node) => sections.observe(node));

    const steps = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) setActiveStep(Number(entry.target.dataset.workflowStep));
      },
      { rootMargin: '-22% 0px -38% 0px', threshold: 0.1 }
    );
    root.querySelectorAll('[data-workflow-step]').forEach((node) => steps.observe(node));

    const scenes = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          entry.target.classList.toggle('lp-scene-asleep', !entry.isIntersecting);
      },
      { rootMargin: '80px' }
    );
    root.querySelectorAll('[data-animated-scene]').forEach((node) => scenes.observe(node));

    let frame = 0;
    const paintScroll = () => {
      frame = 0;
      const available = document.documentElement.scrollHeight - window.innerHeight;
      root.style.setProperty(
        '--lp-scroll-progress',
        available > 0 ? Math.min(1, Math.max(0, window.scrollY / available)) : 0
      );
      root.classList.toggle('lp-has-scrolled', window.scrollY > 20);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(paintScroll);
    };
    const onVisibility = () => root.toggleAttribute('data-tab-hidden', document.hidden);
    paintScroll();
    onVisibility();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      reveal.disconnect();
      sections.disconnect();
      steps.disconnect();
      scenes.disconnect();
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      root.classList.remove('lp-motion-ready');
      document.documentElement.classList.remove('lp-scroll-page');
    };
  }, [rootRef, reducedMotion]);

  return { reducedMotion, activeStep, activeSection };
}
