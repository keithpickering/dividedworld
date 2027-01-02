Record, written 2027-01-02.

# A picture's description on the page and in the composer

For #3089, Task 5 of docs/plans/2027-01-01-picture-descriptions-plan.md, by eye. Captured from the end-to-end build (the
in-memory backend) at 1280 and 390 wide, at a device scale of 2. The picture is a drawing made for this record, and the
description was typed by hand into the backend: no model wrote it and no outside address was fetched. The HUD is hidden.

- `desktop-thread-picture.png`, `phone-thread-picture.png`: a post whose picture loads. The description is its alternative
  text, so nothing on the page changes.
- `desktop-thread-no-file.png`, `phone-thread-no-file.png`: the same description where the file no longer loads. The browser
  draws it in the picture's place, and it wraps inside the post.
- `desktop-composer.png`, `phone-composer.png`: "Describe your pictures" open, with the machine's description under the
  box, which stays empty.

In Chromium, copying a post writes each picture's alternative text into both the plain and the HTML clipboard. The copy
taken while capturing these held "Image from pictures.example" and none of the description.
