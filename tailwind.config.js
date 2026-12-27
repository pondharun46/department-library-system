/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Bottle Green × Bone Design System (Light Mode Only)
        brand: {
          DEFAULT: '#153D30',
          primary: '#153D30',
          secondary: '#1B513D',
          forest: '#426B50',
          hover: '#0E3025',
        },
        surface: {
          workspace: '#F2EFE5',
          bone: '#E8E1CF',
          ivory: '#F5F0E5',
          card: '#FAF9F4',
          elevated: '#FFFFFF',
        },
        ink: {
          primary: '#26332C',
          secondary: '#59665D',
          muted: '#707A70',
        },
        sage: {
          DEFAULT: '#A5B5A0',
        },
        brass: {
          DEFAULT: '#A88445',
        },
        line: {
          DEFAULT: '#DDDCD0',
          strong: '#C9C8BA',
        },
        sidebar: {
          bg: '#153D30',
          active: '#1B513D',
          text: '#F2EFE5',
          muted: '#C5D3C8',
        },
        status: {
          available: {
            text: '#315B43',
            bg: '#E4EEE5',
          },
          issued: {
            text: '#315B78',
            bg: '#E4EDF4',
          },
          reserved: {
            text: '#76551F',
            bg: '#F2EAD8',
          },
          overdue: {
            text: '#76551F',
            bg: '#F2EAD8',
          },
          lost: {
            text: '#59665D',
            bg: '#E9ECE7',
          },
          damaged: {
            text: '#8A5A12',
            bg: '#F5EBD8',
          },
          maintenance: {
            text: '#59665D',
            bg: '#E9ECE7',
          },
        },
        // Primary — Deep Bottle Green scale (preserves primary-* compatibility)
        primary: {
          50: '#E4EEE5',
          100: '#D0E2D4',
          200: '#A5B5A0',
          300: '#7D9B84',
          400: '#426B50',
          500: '#315B43',
          600: '#1B513D',
          700: '#153D30',
          800: '#0E3025',
          900: '#26332C',
          950: '#091E17',
          DEFAULT: '#153D30',
        },
        // Secondary — Warm Stone/Sage neutral scale
        secondary: {
          50: '#FAF9F4',
          100: '#F2EFE5',
          200: '#DDDCD0',
          300: '#C9C8BA',
          400: '#A5B5A0',
          500: '#707A70',
          600: '#59665D',
          700: '#3F4B43',
          800: '#26332C',
          900: '#19221D',
        },
        // Accent — Antique Brass
        accent: {
          50: '#F5EBD8',
          100: '#EFE0C2',
          200: '#DFC48F',
          300: '#CAA465',
          400: '#B89352',
          500: '#A88445',
          600: '#8A6932',
          700: '#76551F',
          800: '#5B4118',
          900: '#443012',
        },
        success: {
          50: '#E4EEE5',
          100: '#CCE0CE',
          200: '#A5C7AA',
          300: '#7BAE83',
          400: '#4D8A5A',
          500: '#315B43',
          600: '#274B37',
          700: '#1E3C2B',
          800: '#162D20',
          900: '#0F1F16',
        },
        warning: {
          50: '#F2EAD8',
          100: '#EADBBF',
          200: '#DBC294',
          300: '#C8A366',
          400: '#B58940',
          500: '#8A5A12',
          600: '#76551F',
          700: '#5E4318',
          800: '#473212',
          900: '#32230D',
        },
        error: {
          50: '#F5E5E0',
          100: '#ECD0C7',
          200: '#DDB0A2',
          300: '#C88977',
          400: '#AD614E',
          500: '#8B3F32',
          600: '#763328',
          700: '#6D3940',
          800: '#522620',
          900: '#3B1B17',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['"DM Serif Display"', 'Georgia', 'serif'],
      },
      borderRadius: {
        card: '10px',
      },
      boxShadow: {
        subtle: '0 1px 2px 0 rgb(38 51 44 / 0.04)',
        card: '0 1px 2px 0 rgb(38 51 44 / 0.05)',
        'card-hover': '0 4px 12px -2px rgb(18 60 47 / 0.08), 0 1px 3px 0 rgb(38 51 44 / 0.04)',
        elevated: '0 8px 24px -4px rgb(18 60 47 / 0.10), 0 2px 6px -2px rgb(38 51 44 / 0.05)',
      },
      transitionTimingFunction: {
        ui: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'ui-in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
        drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
      transitionDuration: {
        press: '150ms',
        ui: '180ms',
      },
    },
  },
  plugins: [],
};
