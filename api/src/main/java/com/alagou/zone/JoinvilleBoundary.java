package com.alagou.zone;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Polygon;
import org.locationtech.jts.geom.prep.PreparedGeometry;
import org.locationtech.jts.geom.prep.PreparedGeometryFactory;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

public final class JoinvilleBoundary {

    private static final String RESOURCE = "joinville-boundary.json";
    private static final GeometryFactory GEOMETRY_FACTORY = new GeometryFactory();
    private static final PreparedGeometry BOUNDARY = load();

    private JoinvilleBoundary() {
    }

    public static boolean contains(double lat, double lng) {
        return BOUNDARY.covers(GEOMETRY_FACTORY.createPoint(new Coordinate(lng, lat)));
    }

    private static PreparedGeometry load() {
        try (InputStream is = new ClassPathResource(RESOURCE).getInputStream()) {
            JsonNode ring = new ObjectMapper().readTree(is)
                    .path("features").path(0).path("geometry").path("coordinates").path(0);
            Coordinate[] coordinates = new Coordinate[ring.size()];
            for (int i = 0; i < ring.size(); i++) {
                coordinates[i] = new Coordinate(ring.get(i).get(0).asDouble(), ring.get(i).get(1).asDouble());
            }
            Polygon polygon = GEOMETRY_FACTORY.createPolygon(coordinates);
            return PreparedGeometryFactory.prepare(polygon);
        } catch (IOException e) {
            throw new UncheckedIOException("Failed to load " + RESOURCE, e);
        }
    }
}
