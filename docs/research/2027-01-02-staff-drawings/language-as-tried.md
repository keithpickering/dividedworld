# The drawing tool
You draw on a 256 by 224 pixel canvas (x goes right, y goes down, 0 0 is the top left). There is no smoothing: every pixel is one solid color.
Write one command a line. They are drawn in order, later ones on top. Colors are #rrggbb.

bg COLOR                                   fill the canvas
rect X Y W H COLOR                         a filled box
box X Y W H COLOR                          an outline, 1 pixel thick
oval X Y W H COLOR                         a filled oval inside that box
line X1 Y1 X2 Y2 THICK COLOR
poly COLOR X1 Y1 X2 Y2 X3 Y3 ...           a filled shape
text X Y SIZE COLOR OUTLINE words to the end of the line
    SIZE is 1 to 4. A letter is 6 by 11 pixels at size 1, twice that at 2, and so on. X Y is its top left. OUTLINE is a color or none.
sprite NAME K=COLOR K=COLOR ...            start a sprite of your own; the lines after it are its rows, one character a pixel,
                                           "." is see-through, and a line saying only "end" ends it. At most 32 by 32.
put NAME X Y SCALE [flip]                  draw a sprite (X Y is its top left)
tile NAME X Y SCALE COLUMNS ROWS           draw it many times, edge to edge

Ready-made sprites you may put or tile without defining them (a real Wiggler sheet drawn by a member of the board):
wiggler (57 by 34, the whole caterpillar, facing left), wiggler-head (22 by 24), wiggler-head-angry (22 by 24, red), wiggler-body and
wiggler-body-angry (12 by 12, one round segment), wiggler-foot (14 by 11)
A line that cannot be read is skipped. At most 200 lines, rows of sprites included.
