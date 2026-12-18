import os

from postgresql_audit import versioning_manager
from sqlalchemy import Column, Integer, String, create_engine, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session, configure_mappers, declarative_base


Base = declarative_base()
versioning_manager.init(Base)


class Dataset(Base):
    __tablename__ = "audit_test_dataset"
    __versioned__ = {}

    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    metadata_json = Column(JSONB, nullable=False)


engine = create_engine(os.environ["AUDIT_DATABASE_URL"])

configure_mappers()

print("\n--- Database connection ---")

with engine.connect() as conn:
    print(conn.execute(text("""
        SELECT current_user,
               current_setting('is_superuser')
    """)).fetchone())

print("\n--- Creating tables and audit triggers ---")

with engine.begin() as connection:
    print("Creating audit transaction table...")
    versioning_manager.transaction_cls.__table__.create(
        connection, checkfirst=True
    )

    print("Creating audit activity table and functions...")
    versioning_manager.activity_cls.__table__.create(
        connection, checkfirst=True
    )

    print("Creating audited dataset table...")
    Dataset.__table__.create(
        connection, checkfirst=True
    )

print("Tables created successfully")

Activity = versioning_manager.activity_cls

with Session(engine) as session:

    print("\n--- INSERT test ---")

    dataset = Dataset(
        title="Original dataset",
        metadata_json={"keyword": ["transportation"]},
    )

    session.add(dataset)
    session.commit()

    print("INSERT successful")

    print("\n--- UPDATE test ---")

    dataset.title = "Updated dataset"
    dataset.metadata_json = {"keyword": ["transportation", "roads"]}

    session.commit()

    print("UPDATE successful")

    print("\n--- DELETE test ---")

    session.delete(dataset)
    session.commit()

    print("DELETE successful")

    print("\n--- Audit history ---")

    activities = (
        session.query(Activity)
        .filter(Activity.table_name == Dataset.__tablename__)
        .order_by(Activity.id.desc())
        .limit(3)
        .all()
    )

    activities.reverse()

    for activity in activities:
        print(f"\nActivity ID: {activity.id}")
        print(f"Operation: {activity.verb}")
        print(f"Table: {activity.table_name}")
        print(f"Old data: {activity.old_data}")
        print(f"Changed data: {activity.changed_data}")

    assert [a.verb for a in activities] == [
        "insert", "update", "delete"
    ]

    print("\nPASS: All three audit operations captured.")

engine.dispose()
