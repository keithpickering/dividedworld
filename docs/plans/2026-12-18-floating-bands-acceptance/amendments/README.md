# Amendments

01 e2e/floating-bands.acceptance.spec.ts (Task 2): the recorder read each frame inside its own frame callback, asked for before the driver's, so the frame that scrolls always read 0 though it painted the offset; on a loaded runner, whose next frame comes over 100ms later, that was the only sample (#1986, #2173). It now reads each frame after all of the frame's callbacks; every bound and case is unchanged.
