import { gift } from './gift';

export const advent = {
  nicknames: gift.nicknames,
  storageKey: 'advent-reveal-v1',
  gate: {
    title: 'Hvad er dit kælenavn?',
    copy: 'Der ligger en lille adventsgave og venter på dig. Først skal jeg lige vide, at det er dig.',
    alternatives: 'Du havde også fået adgang, hvis du havde svaret følgende:',
    error: 'Det var ikke lige det kælenavn, jeg tænkte på. Prøv et andet ♥',
  },
  riddle: {
    title: 'Hvor skal vi hen?',
    copy: 'Vi skal til Aarhus, til en klinik ved Rådhuset, hvor man kan lægge sig til rette og blive forkælet. Klinikken bærer navn efter sin indehaver, som har drevet den siden 1984. Hvad hedder stedet? (To ord er nok.)',
    hints: ['Det første ord er HELLE.', 'Det andet ord er THORUP.'],
    answers: ['Helle Thorup', 'Helle Thorup Klinik'],
    error: 'Ikke helt endnu. Prøv igen — eller få et lille hint.',
  },
  title: '1x Skræddersyet ansigtsbehandling',
  destination: 'Helle Thorup Klinik',
  place: 'Aarhus · Kun til dig',
  message: 'Tid til dig selv: fugt, pleje og ro til huden. Behandlingen bliver tilpasset netop din hud af en af klinikkens behandlere.',
  details: [
    { label: 'Hvor', value: 'Park Allé 5, Aarhus, ved Rådhuset' },
    { label: 'Hvornår', value: 'Endnu ikke booket. Vi finder tiden sammen.' },
    { label: 'Åbent', value: 'Mandag–fredag kl. 10.00–17.30, lørdag efter aftale' },
    { label: 'Kontakt', value: 'Tlf. +45 86 18 39 00 · aarhus@hellethorup.dk' },
  ],
  lengths: [
    { time: '25 min.', title: 'Kort og effektiv', description: 'Fugt, næring og ny energi.' },
    { time: '50 min.', title: 'Klassikeren', description: 'Fugt, pleje og vitalitet, tilpasset din hudtype.' },
    { time: '75 min.', title: 'Lidt ekstra', description: 'Optimal pleje, inklusive retning af bryn.' },
    { time: '90 min.', title: 'Den fulde pakke', description: 'Intens pleje med mulighed for retning af bryn og Silkpeel.' },
  ],
  note: 'Længden vælger vi, når vi booker. Afbud skal ske telefonisk senest 24 timer før, ellers opkræver klinikken et gebyr på 500 kr.',
  closing: 'Glædelig advent. Jeg håber, du bliver rigtig forkælet ♥',
} as const;
