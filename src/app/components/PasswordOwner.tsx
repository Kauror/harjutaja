// The app has two passwords on one address and asks no username. Browsers save
// passwords by address and username, so without one the family and the parent
// password would overwrite each other. This gives each its own name in the
// password manager; nobody sees or fills it. No `name` attribute: a form sent
// before the page's script is ready must not put anything in the address.
export type PasswordOwnerName = 'pere' | 'vanem';

export default function PasswordOwner({ owner }: { owner: PasswordOwnerName }) {
  return (
    <span className='sr-only' aria-hidden='true'>
      <input type='text' id={`password-owner-${owner}`} autoComplete='username' value={owner} readOnly tabIndex={-1} />
    </span>
  );
}
