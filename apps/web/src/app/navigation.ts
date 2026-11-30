import { BookOpen, CalendarDays, House, Refrigerator, Settings } from '@lucide/vue'
import type { Component } from 'vue'

export type NavigationItem = {
  name: string
  path: string
  label: string
  description: string
  icon: Component
  mobilePrimary: boolean
}

export const navigationItems = [
  {
    name: 'home',
    path: '/',
    label: 'Aujourd’hui',
    description: 'Le repas du moment, le menu du jour et les produits à consommer vite.',
    icon: House,
    mobilePrimary: true,
  },
  {
    name: 'planning',
    path: '/planning',
    label: 'Menus',
    description: 'Organiser la semaine et ajuster les prochaines box Quitoque.',
    icon: CalendarDays,
    mobilePrimary: true,
  },
  {
    name: 'recipes',
    path: '/recettes',
    label: 'Recettes',
    description: 'Bibliothèque du foyer, idées avec le frigo et recherche web.',
    icon: BookOpen,
    mobilePrimary: true,
  },
  {
    name: 'fridge',
    path: '/frigo',
    label: 'Frigo',
    description: 'Gérer le contenu du frigo, du placard et du congélateur.',
    icon: Refrigerator,
    mobilePrimary: true,
  },
  {
    name: 'settings',
    path: '/parametres',
    label: 'Paramètres',
    description: 'Gérer les préférences du foyer.',
    icon: Settings,
    mobilePrimary: false,
  },
] satisfies readonly NavigationItem[]

export const sidebarNavigationItems = navigationItems.filter((item) => item.name !== 'settings')

export const mobileNavigationItems = navigationItems.filter((item) => item.mobilePrimary)

export const settingsNavigationItem = navigationItems.find((item) => item.name === 'settings')!
