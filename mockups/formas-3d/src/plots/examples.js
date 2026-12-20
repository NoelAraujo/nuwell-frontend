// Restricted plot reader. No Julia/Python runtime and no dynamic code execution.
const laserSource = `using GLMakie
myBG = RGBf(6/255, 0, 26/255)
myGridColor = RGBf(30/255, 0, 30/255)
sensor_color = RGBf(247/255,94/255,133/255)
myColor = cgrad([RGBf(4/255,0,21/255), RGBf(0,81/255,123/255),
                 RGBf(0,221/255,236/255), RGBf(201/255,251/255,1)])
fig = Figure(backgroundcolor=myBG)
ax = Axis3(fig[1,1]; xlabel="X", ylabel="Y", zlabel="Z")
# Matrizes externas: atoms.r (3×N), sensors (3×M), vol[x][y][z]
x_a, y_a, z_a = atoms.r[1,:], atoms.r[2,:], atoms.r[3,:]
sx, sy, sz = sensors[1,:], sensors[2,:], sensors[3,:]
w₀ = 3π
x = LinRange(-15, 15, 100)
y = LinRange(-15, 15, 100)
z = LinRange(-15, 15, 100)
plt = volumeslices!(ax, x, y, z, vol, colormap=myColor)
plt[:update_yz][](99)
plt[:update_xz][](99)
plt[:update_xy][](1)
validIdx = 1:6000
scatter!(ax, x_a[validIdx], y_a[validIdx], z_a[validIdx],
         color=z_a[validIdx], colormap=myColor, markersize=20, strokewidth=0.5)
a = w₀/2
b = w₀/2
c = 12.0
u = LinRange(-1, 1, 50)
v = LinRange(0, 2*pi, 50)
X = [a*cosh(u)*cos(v) for u in u, v in v]
Y = [b*cosh(u)*sin(v) for u in u, v in v]
Z = [c*sinh(u) for u in u, v in v]
surface!(ax, X, Y, Z; color=sqrt.(X .^ 2 .+ Y .^ 2 .+ Z .^ 2), colormap=myColor)
wireframe!(ax, X, Y, Z; linewidth=0.5)
scatter!(ax, sx, sy, sz, color=sensor_color, markersize=20)
xlims!(ax,-15,15)
ylims!(ax,-15,15)
zlims!(ax,-15,15)`;
const matrixSource = `using GLMakie
# Cada coluna contém um ponto (x, y, z).
R = [-3 -2 -1 0 1 2 3;
      0  1  2 3 2 1 0;
      0  2  3 4 3 2 0]
fig = Figure()
ax = Axis3(fig[1,1])
lines!(ax, R[1,:], R[2,:], R[3,:], color=:cyan)
scatter!(ax, R[1,:], R[2,:], R[3,:], color=R[3,:], markersize=30)`;
const pySource = `import numpy as np
import matplotlib.pyplot as plt
fig = plt.figure()
ax = fig.add_subplot(projection="3d")
x = np.linspace(-4, 4, 64)
y = np.linspace(-4, 4, 64)
X, Y = np.meshgrid(x, y)
Z = np.sin(np.sqrt(X**2 + Y**2))
ax.plot_surface(X, Y, Z, cmap="viridis")
ax.plot_wireframe(X, Y, Z, color="navy")
ax.scatter([0,1,-1], [0,2,2], [1.8,1.5,2], color="orange", s=60)`;

export { laserSource, matrixSource, pySource };
