export interface TeamMember {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string;
  linkedinUrl: string;
}

export const TEAM_NAME = 'Team Ao Nexus';

export const TEAM_MEMBERS: readonly TeamMember[] = [
  {
    id: 'omar-mostafa',
    name: 'Omar Mostafa',
    initials: 'OM',
    avatarUrl: '/team/omar.jpg',
    linkedinUrl: 'https://www.linkedin.com/in/omar-mostafa-61975b35a/',
  },
  {
    id: 'mostafa-khaled',
    name: 'Mostafa Khaled',
    initials: 'MK',
    avatarUrl: '/team/mostafa.jpg',
    linkedinUrl: 'https://www.linkedin.com/in/mostafa-khaled-020341388/',
  },
  {
    id: 'adham',
    name: 'Adham',
    initials: 'AD',
    avatarUrl: '/team/adham.jpg',
    linkedinUrl: 'https://www.linkedin.com/in/adham0a/',
  },
  {
    id: 'abdallah-farouk',
    name: 'Abdallah M. Farouk',
    initials: 'AF',
    avatarUrl: '/team/abdallah.jpg',
    linkedinUrl: 'https://www.linkedin.com/in/abdallah-m-farouk-8959b1300/',
  },
] as const;
