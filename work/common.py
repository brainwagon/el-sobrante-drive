from pyproj import Transformer
T=Transformer.from_crs(4326,26910,always_xy=True)
CX,CY=565400.0,4202500.0 # map centre, UTM zone 10N
HALF=3456
X0,Y0,X1,Y1=CX-HALF,CY-HALF,CX+HALF,CY+HALF
