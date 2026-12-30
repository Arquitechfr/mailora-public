import { getTerminalColorMode } from '@earendil-works/pi-tui';

export interface Theme {
  coral: (text: string) => string;
  dim: (text: string) => string;
  bold: (text: string) => string;
  good: (text: string) => string;
  bad: (text: string) => string;
}

/** Colours of the brand on the terminal's own background, dark or light. None with `NO_COLOR`. */
export function makeTheme(env: NodeJS.ProcessEnv): Theme {
  const paint = (open: string, close: string) => (text: string) => (env.NO_COLOR || !text ? text : `\u001b[${open}m${text}\u001b[${close}m`);
  return {
    coral: paint(getTerminalColorMode() === 'truecolor' ? '38;2;240;90;53' : '38;5;203', '39'),
    dim: paint('2', '22'),
    bold: paint('1', '22'),
    good: paint('32', '39'),
    bad: paint('31', '39'),
  };
}

/** The envelope and its coral gauge. */
export const logo = ({ bold, coral }: Theme): string[] => [
  `${bold('▄▄▄▄▄▄▄▄▄▄')} ${coral('▄▄')}`,
  `${bold('█▄ ▀██▀ ▄█')} ${coral('██')}`,
  `${bold('███▄▄▄▄███')} ${coral('██')}`,
  `${bold('▀▀▀▀▀▀▀▀▀▀')} ${coral('▀▀')}`,
];
