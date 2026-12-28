export function AboutPage() {
  return (
    <>
      <h1>About Stall Ahead</h1>
      <p>
        Stall Ahead helps people find roadside stalls and honesty boxes across Aotearoa New Zealand. It's free, and the
        stalls are added by the community.
      </p>
      <p><strong>Please pull over somewhere safe before you use it.</strong></p>

      <h2>Put it on your phone</h2>
      <p><strong>iPhone:</strong> in Safari, tap Share, then Add to Home Screen.</p>
      <p><strong>Android:</strong> in Chrome, open the menu, then tap Add to Home screen or Install app.</p>

      <h2>Without signal</h2>
      <p>
        You can still see the stalls from your last visit, photos you've opened and parts of the map you've looked at. Stock
        updates, reports and new stalls are kept on your phone. They're sent when you next open the app with signal.
      </p>

      <h2>Your privacy</h2>
      <ul>
        <li>You can look around and update stock without an account.</li>
        <li>If you sign in, we keep your email address. We use it only for signing in and never show it to anyone.</li>
        <li>We record who added each stall, so they can change it later. That isn't shown either.</li>
        <li>"Near me" uses your location on your phone only. It isn't sent to us.</li>
        <li>When you add a stall, its pin is public. Location data is removed from photos.</li>
        <li>To stop spam we count requests using a scrambled form of your internet address.</li>
        <li>There are no ads and no tracking.</li>
        <li>The map comes from OpenFreeMap, which can see which parts of the map your phone asks for.</li>
        <li>The app runs on Cloudflare, and sign-in emails are sent by Resend.</li>
      </ul>
      <p>To have a stall taken down, open its page and tap Report a problem.</p>

      <h2>Credits</h2>
      <p>
        Map by <a href="https://openfreemap.org">OpenFreeMap</a>, © <a href="https://www.openmaptiles.org/">OpenMapTiles</a>,
        data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>. Region suggestions use{' '}
        <a href="https://www.geonames.org">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>).
      </p>
    </>
  );
}
