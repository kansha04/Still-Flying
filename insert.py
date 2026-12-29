import psycopg2
from config import get_config

def insert_aircraft_type(
    manufacturer,
    model,
    variant,
    icao_type_code,
    units_built_text=None,
    first_flight=None,
    conn=None,
):
    """Insert or update an aircraft type in the database."""
    sql = """INSERT INTO aircraft_types (
                 manufacturer, model, variant, icao_type_code,
                 units_built_text, first_flight
             )
             VALUES (%s, %s, %s, %s, %s, %s)
             ON CONFLICT (manufacturer, model) DO UPDATE SET
                 variant = COALESCE(EXCLUDED.variant, aircraft_types.variant),
                 icao_type_code = COALESCE(EXCLUDED.icao_type_code, aircraft_types.icao_type_code),
                 units_built_text = COALESCE(EXCLUDED.units_built_text, aircraft_types.units_built_text),
                 first_flight = COALESCE(EXCLUDED.first_flight, aircraft_types.first_flight)"""
    params = (
        manufacturer,
        model,
        variant,
        icao_type_code,
        units_built_text,
        first_flight,
    )

    # If a connection isn't provided, create a new one for this single operation
    if conn is None:
        config = get_config()
        try:
            with psycopg2.connect(**config) as new_conn:
                with new_conn.cursor() as cur:
                    cur.execute(sql, params)
                    new_conn.commit()
        except (Exception, psycopg2.DatabaseError) as error:
            print(error)
    else:
        # Use the provided connection; let exceptions propagate so the caller can roll back
        with conn.cursor() as cur:
            cur.execute(sql, params)


