# The event band's two benches

Record, written 2026-12-14. The two look-and-feel prototypes the event band's design session
(`docs/plans/2026-12-14-event-band-design.md`) drew with the owner. Each is one self-contained HTML file that opens in
a browser from a checkout, with the instance's Anton and Barlow Condensed inlined. Both are throwaway: no engine code,
no instance import, synthesized stand-ins for the sounds, and placeholder words and colors.

- `prototype.html` is the first bench: a reveal or an announced Turn as a cloth banner in the House theme. The owner
  called it "a good direction" that needed more pizzazz, and it is not built.
- `hype-card.html` is the second: the same Acts as a window onto the glass set in the thread, with the air, a frosted
  pane, the lit seam and the class as a steel plate. The owner was "happy with this look, other than reactions". The
  design builds this one: its layout, its five stories and their order of events, and its sounds.

Neither is code to copy. The second bench's air is a shader of its own (the build uses the instance's haze), its colors
are literals (the build uses the glass's tokens), its lengths are its own, and its four reaction buttons are not built.
The build's pictures, which are compared with the bench by eye, are the stories in
`engine/ui/thread/EventBand.board.stories.tsx`.
