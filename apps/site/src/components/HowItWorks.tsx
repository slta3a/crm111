import type { Dictionary } from '@/lib/i18n';

export default function HowItWorks({ dict }: { dict: Dictionary }) {
  const steps = [
    { title: dict.hw1T, desc: dict.hw1D },
    { title: dict.hw2T, desc: dict.hw2D },
    { title: dict.hw3T, desc: dict.hw3D },
    { title: dict.hw4T, desc: dict.hw4D },
  ];

  return (
    <section id="how" className="py-16 sm:py-20">
      <div className="container-page">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold sm:text-3xl">{dict.hwTitle}</h2>
          <p className="mt-3 text-base leading-7 text-textSecondary">{dict.hwSub}</p>
        </div>

        <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title} className="relative">
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-5 hidden h-px w-[calc(100%-3.5rem)] bg-border lg:block ltr:left-12 rtl:right-12"
                />
              )}
              <span className="grid h-10 w-10 place-items-center rounded-full bg-primary text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-4 font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-6 text-textSecondary">{step.desc}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
