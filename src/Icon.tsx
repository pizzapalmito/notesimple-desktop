import logo from '../assets/app.svg';
import { iconPaths, type IconName } from './iconData';
export function Icon({ name, size = 19 }: { name: IconName; size?: number }) {
  if (name === 'diagram') return <img src={logo} width={size} height={size} alt="" />;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconPaths[name] }} />;
}
